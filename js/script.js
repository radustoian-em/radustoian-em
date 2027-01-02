(() => {
  'use strict';

  // Activate deferred non-critical stylesheets without inline onload handlers (CSP-safe)
  const activateAsyncStyles = () => {
    document.querySelectorAll('link[data-async-style]').forEach((link) => {
      if (link.media === 'all') return;
      if (link.sheet || document.readyState === 'complete') {
        link.media = 'all';
      } else {
        link.addEventListener('load', () => {
          link.media = 'all';
        }, { once: true });
      }
    });
  };
  activateAsyncStyles();

  document.addEventListener('DOMContentLoaded', () => {
    activateAsyncStyles();

    const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const isFinePointer = window.matchMedia('(hover: hover) and (pointer: fine)').matches;

    // 1. Global Image Error Handler
    const handleImgError = (img) => {
      if (img.dataset.fallbackSrc && img.src !== img.dataset.fallbackSrc) {
        img.src = img.dataset.fallbackSrc;
      } else {
        img.style.display = 'none';
        const fallback =
          img.closest('.hero-portrait')?.querySelector('.fallback') ||
          (img.nextElementSibling && img.nextElementSibling.classList.contains('fallback')
            ? img.nextElementSibling
            : null);
        if (fallback) {
          fallback.hidden = false;
          fallback.style.display = 'flex';
        }
      }
    };

    document.querySelectorAll('img').forEach((img) => {
      img.addEventListener('error', () => handleImgError(img), { once: true });
      if (img.complete && img.naturalWidth === 0) {
        handleImgError(img);
      }
    });

    // 2. Desktop-only Cursor Glow (Single passive listener, GPU translate3d, zero initial layer/reflow cost)
    const cursorGlow = document.getElementById('cursorGlow');
    if (cursorGlow && isFinePointer && !prefersReducedMotion) {
      let mouseX = -1000;
      let mouseY = -1000;
      let glowTicking = false;
      let glowVisible = false;

      window.addEventListener('pointermove', (e) => {
        if (e.pointerType && e.pointerType !== 'mouse') return;
        mouseX = e.clientX;
        mouseY = e.clientY;
        if (!glowTicking) {
          glowTicking = true;
          requestAnimationFrame(() => {
            if (!glowVisible) {
              cursorGlow.style.opacity = '1';
              glowVisible = true;
            }
            cursorGlow.style.transform = `translate3d(${mouseX}px, ${mouseY}px, 0) translate(-50%, -50%)`;
            glowTicking = false;
          });
        }
      }, { passive: true });
    }

    // 3. Mobile Navigation Menu Toggle (CSS drives icon swap & rotation via aria-expanded)
    const navToggle = document.getElementById('navToggle');
    const navbar = document.getElementById('navbar');
    const navBackdrop = document.getElementById('navBackdrop');

    if (navToggle && navbar) {
      const closeMobileNav = () => {
        navbar.classList.remove('mobile-open');
        document.body.classList.remove('menu-open');
        if (navBackdrop) navBackdrop.classList.remove('active');
        navToggle.setAttribute('aria-expanded', 'false');
      };

      const openMobileNav = () => {
        navbar.classList.add('mobile-open');
        document.body.classList.add('menu-open');
        if (navBackdrop) navBackdrop.classList.add('active');
        navToggle.setAttribute('aria-expanded', 'true');
      };

      navToggle.addEventListener('click', (e) => {
        e.stopPropagation();
        if (navbar.classList.contains('mobile-open')) {
          closeMobileNav();
        } else {
          openMobileNav();
        }
      });

      if (navBackdrop) {
        navBackdrop.addEventListener('click', closeMobileNav);
      }

      document.addEventListener('click', (e) => {
        if (
          navbar.classList.contains('mobile-open') &&
          !navbar.contains(e.target) &&
          !navToggle.contains(e.target)
        ) {
          closeMobileNav();
        }
      });

      window.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && navbar.classList.contains('mobile-open')) {
          closeMobileNav();
          navToggle.focus();
        }
      });

      window.addEventListener('resize', () => {
        if (window.innerWidth > 960 && navbar.classList.contains('mobile-open')) {
          closeMobileNav();
        }
      }, { passive: true });

      navbar.querySelectorAll('a').forEach((a) => {
        a.addEventListener('click', () => {
          if (window.innerWidth <= 960) {
            closeMobileNav();
          }
        });
      });
    }

    // 4. Active Section Scrollspy (Native CSS scroll-target-group + IntersectionObserver fallback)
    const sections = document.querySelectorAll('section[id]');
    const navLinks = document.querySelectorAll('.nav-links a');

    if (navLinks.length) {
      if (CSS.supports('scroll-target-group: auto')) {
        const syncAriaCurrent = () => {
          const currentLink = document.querySelector('.nav-links a:target-current');
          navLinks.forEach((link) => {
            if (link === currentLink) {
              link.setAttribute('aria-current', 'true');
            } else {
              link.removeAttribute('aria-current');
            }
          });
        };

        if ('onscrollend' in window) {
          document.addEventListener('scrollend', syncAriaCurrent, { passive: true });
        } else {
          let spyTimer = null;
          window.addEventListener('scroll', () => {
            clearTimeout(spyTimer);
            spyTimer = setTimeout(syncAriaCurrent, 120);
          }, { passive: true });
        }
      } else if ('IntersectionObserver' in window) {
        const linkMap = new Map();
        navLinks.forEach((l) => {
          const href = l.getAttribute('href');
          if (href && href.startsWith('#')) {
            linkMap.set(href.slice(1), l);
          }
        });

        const setActiveNav = (id) => {
          const targetLink = linkMap.get(id);
          navLinks.forEach((l) => {
            const active = l === targetLink;
            l.classList.toggle('active', active);
            if (active) {
              l.setAttribute('aria-current', 'true');
            } else {
              l.removeAttribute('aria-current');
            }
          });
        };

        const visibleSections = new Set();
        const observer = new IntersectionObserver((entries) => {
          entries.forEach((entry) => {
            const id = entry.target.id || (entry.target.tagName === 'FOOTER' ? 'connect' : '');
            if (!id) return;
            if (entry.isIntersecting) {
              visibleSections.add(id);
            } else {
              visibleSections.delete(id);
            }
          });

          for (const sec of sections) {
            if (visibleSections.has(sec.id)) {
              setActiveNav(sec.id);
              break;
            }
          }
          if (visibleSections.has('connect')) {
            setActiveNav('connect');
          }
        }, {
          rootMargin: '-15% 0px -55% 0px',
          threshold: [0, 0.2]
        });

        sections.forEach((s) => observer.observe(s));
        const footer = document.querySelector('footer');
        if (footer) observer.observe(footer);
      }
    }

    // 5. CSS Scroll-Snap Carousel Controls & Accessible Status Sync
    const desktopMediaQuery = window.matchMedia('(min-width: 641px)');
    const mobileMediaQuery = window.matchMedia('(max-width: 640px)');
    const sliderInstances = [];
    const slidersById = {};

    function setupCarousel(wrapper) {
      const mode = wrapper.dataset.carouselMode || 'always';
      const carouselId = wrapper.dataset.carouselId || '';
      const track = wrapper.querySelector('.slider-track');
      const prevBtn = wrapper.querySelector('[data-carousel-prev]');
      const nextBtn = wrapper.querySelector('[data-carousel-next]');
      const statusEl = wrapper.querySelector('[data-carousel-status]');
      if (!track || !prevBtn || !nextBtn) return null;

      const slides = Array.from(track.children);
      const totalItems = slides.length;
      let pendingIndex = 0;
      let lastSettledIndex = 0;
      let hasInteracted = false;

      function isCarouselActive() {
        return mode === 'always' || !desktopMediaQuery.matches;
      }

      function getItemsPerView() {
        return (mode === 'always' && desktopMediaQuery.matches) ? 2 : 1;
      }

      function getMaxIndex() {
        return Math.max(0, totalItems - getItemsPerView());
      }

      function syncButtons(index) {
        if (!isCarouselActive()) {
          prevBtn.disabled = true;
          nextBtn.disabled = true;
          return;
        }
        const maxIndex = getMaxIndex();
        const clamped = Math.min(Math.max(0, index), maxIndex);
        const prevWasFocused = document.activeElement === prevBtn;
        const nextWasFocused = document.activeElement === nextBtn;

        prevBtn.disabled = clamped <= 0;
        nextBtn.disabled = clamped >= maxIndex;

        if (prevWasFocused && prevBtn.disabled && !nextBtn.disabled) {
          nextBtn.focus({ preventScroll: true });
        } else if (nextWasFocused && nextBtn.disabled && !prevBtn.disabled) {
          prevBtn.focus({ preventScroll: true });
        }
      }

      function getPadLeft() {
        return parseFloat(getComputedStyle(track).paddingLeft) || 0;
      }

      function getNearestIndex() {
        if (!isCarouselActive() || slides.length === 0) return 0;
        const padLeft = getPadLeft();
        const scrollLeft = track.scrollLeft;
        const maxIndex = getMaxIndex();
        let bestIdx = 0;
        let bestDist = Infinity;
        for (let i = 0; i <= maxIndex; i++) {
          const dist = Math.abs((slides[i].offsetLeft - padLeft) - scrollLeft);
          if (dist < bestDist) {
            bestDist = dist;
            bestIdx = i;
          }
        }
        return bestIdx;
      }

      function announceSlide(index) {
        if (!statusEl || !hasInteracted) return;
        const perView = getItemsPerView();
        const start = index + 1;
        if (perView > 1) {
          const end = Math.min(totalItems, index + perView);
          statusEl.textContent = `Showing items ${start} to ${end} of ${totalItems}`;
        } else {
          statusEl.textContent = `Slide ${start} of ${totalItems}`;
        }
      }

      function goToIndex(targetIndex, animate = true) {
        if (!isCarouselActive() || slides.length === 0) return;
        const maxIndex = getMaxIndex();
        pendingIndex = Math.min(Math.max(0, targetIndex), maxIndex);
        hasInteracted = true;
        syncButtons(pendingIndex);

        const padLeft = getPadLeft();
        const targetLeft = Math.max(0, slides[pendingIndex].offsetLeft - padLeft);
        const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        track.scrollTo({
          left: targetLeft,
          behavior: (animate && !reduceMotion) ? 'smooth' : 'instant'
        });
      }

      function onSettled() {
        if (!isCarouselActive()) {
          pendingIndex = 0;
          lastSettledIndex = 0;
          syncButtons(0);
          return;
        }
        const settled = getNearestIndex();
        pendingIndex = settled;
        syncButtons(settled);
        if (settled !== lastSettledIndex) {
          lastSettledIndex = settled;
          announceSlide(settled);
        }
      }

      prevBtn.addEventListener('click', () => {
        goToIndex(pendingIndex - 1, true);
      });

      nextBtn.addEventListener('click', () => {
        goToIndex(pendingIndex + 1, true);
      });

      if ('onscrollend' in window) {
        track.addEventListener('scrollend', () => {
          hasInteracted = true;
          onSettled();
        }, { passive: true });
      } else {
        let scrollSettleTimer = null;
        track.addEventListener('scroll', () => {
          hasInteracted = true;
          clearTimeout(scrollSettleTimer);
          scrollSettleTimer = setTimeout(onSettled, 120);
        }, { passive: true });
      }

      // Initialize button disabled state with ZERO forced reflow on DOMContentLoaded
      if (!isCarouselActive()) {
        prevBtn.disabled = true;
        nextBtn.disabled = true;
      } else {
        prevBtn.disabled = true;
        nextBtn.disabled = getMaxIndex() === 0;
      }

      const instance = {
        sync() {
          if (!isCarouselActive()) {
            pendingIndex = 0;
            lastSettledIndex = 0;
            syncButtons(0);
            return;
          }
          const idx = getNearestIndex();
          pendingIndex = idx;
          lastSettledIndex = idx;
          syncButtons(idx);
        },
        reset() {
          pendingIndex = 0;
          lastSettledIndex = 0;
          if (isCarouselActive()) {
            track.scrollTo({ left: 0, behavior: 'instant' });
          }
          syncButtons(0);
        }
      };

      sliderInstances.push(instance);
      if (carouselId) slidersById[carouselId] = instance;
      return instance;
    }

    document.querySelectorAll('[data-carousel]').forEach(setupCarousel);

    const clientSlider = slidersById.testimonials;
    const colleagueSlider = slidersById.colleagueTestimonials;

    // 6. Testimonials Modal & Lazy Mobile-Only Overflow / Legacy Scroll-Fade Fallback
    const testimonialsSection = document.getElementById('testimonials');
    const testimonialCards = Array.from(document.querySelectorAll('#testimonials .testimonial-card'));
    let testimonialModal = document.getElementById('testimonialModal');
    if (testimonialsSection && !testimonialModal) {
      const hostPanel = testimonialsSection.querySelector('.panel') || testimonialsSection;
      testimonialModal = document.createElement('dialog');
      testimonialModal.id = 'testimonialModal';
      testimonialModal.className = 'testimonial-modal';
      testimonialModal.setAttribute('closedby', 'any');
      testimonialModal.setAttribute('aria-labelledby', 'testimonialModalAuthor');
      testimonialModal.innerHTML =
        '<div class="testimonial-modal-inner">' +
          '<div class="testimonial-modal-header">' +
            '<div class="quote-mark" aria-hidden="true"></div>' +
            '<form method="dialog">' +
              '<button type="submit" class="testimonial-modal-close" aria-label="Close full testimonial" autofocus>' +
                '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true" focusable="false"><use href="/icons.svg#icon-close"></use></svg>' +
              '</button>' +
            '</form>' +
          '</div>' +
          '<blockquote class="testimonial-modal-quote" id="testimonialModalQuote"></blockquote>' +
          '<div class="testimonial-attr" id="testimonialModalAttr">' +
            '<h3 class="name" id="testimonialModalAuthor"></h3>' +
            '<span class="role" id="testimonialModalRole"></span>' +
            '<span class="context" id="testimonialModalContext"></span>' +
          '</div>' +
        '</div>';
      hostPanel.appendChild(testimonialModal);
    }
    const testimonialModalQuote = document.getElementById('testimonialModalQuote');
    const testimonialModalAuthor = document.getElementById('testimonialModalAuthor');
    const testimonialModalRole = document.getElementById('testimonialModalRole');
    const testimonialModalContext = document.getElementById('testimonialModalContext');
    const supportsUntilFound = 'onbeforematch' in HTMLElement.prototype;

    let testimonialsInView = false;
    let fadeMaskInitialized = false;

    function syncMobileExpandButtons() {
      if (!testimonialsInView || !mobileMediaQuery.matches) return;
      const clientPanel = document.getElementById('clientTestimonialsPanel');
      const colleaguePanel = document.getElementById('colleagueTestimonialsPanel');
      const activePanel = (colleaguePanel && colleaguePanel.classList.contains('is-active'))
        ? colleaguePanel
        : clientPanel;
      const cards = activePanel
        ? Array.from(activePanel.querySelectorAll('.testimonial-card'))
        : testimonialCards;

      const measurements = cards.map((card) => {
        const bq = card.querySelector('blockquote');
        if (!bq || bq.clientHeight === 0) return null;
        return { card, hasOverflow: bq.scrollHeight > bq.clientHeight + 2 };
      });
      measurements.forEach((m) => {
        if (m) m.card.classList.toggle('has-overflow', m.hasOverflow);
      });
    }

    function initOverflowFadeMasks() {
      if (fadeMaskInitialized || !('IntersectionObserver' in window)) return;
      fadeMaskInitialized = true;
      testimonialCards.forEach((card) => {
        const bq = card.querySelector('blockquote');
        if (!bq) return;
        const endSentinel = document.createElement('span');
        endSentinel.setAttribute('aria-hidden', 'true');
        endSentinel.style.cssText = 'display:block;width:1px;height:1px;pointer-events:none;';
        bq.appendChild(endSentinel);
        const obs = new IntersectionObserver((entries) => {
          const entry = entries[entries.length - 1];
          bq.classList.toggle('more-end', !entry.isIntersecting);
        }, { root: bq, threshold: 0.1 });
        obs.observe(endSentinel);
      });
    }

    if (testimonialsSection && 'IntersectionObserver' in window) {
      const sectionObserver = new IntersectionObserver((entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          testimonialsInView = true;
          sectionObserver.disconnect();
          requestAnimationFrame(() => {
            syncMobileExpandButtons();
            initOverflowFadeMasks();
          });
        }
      }, { rootMargin: '200px 0px' });
      sectionObserver.observe(testimonialsSection);
    }

    testimonialCards.forEach((card) => {
      const bq = card.querySelector('blockquote');
      let expandBtn = card.querySelector('.testimonial-expand-btn');
      if (!expandBtn && bq && testimonialModal) {
        const authorName = card.querySelector('.testimonial-attr .name')?.textContent?.trim() || 'author';
        expandBtn = document.createElement('button');
        expandBtn.type = 'button';
        expandBtn.className = 'testimonial-expand-btn';
        expandBtn.setAttribute('aria-label', `Expand testimonial by ${authorName}`);
        expandBtn.innerHTML =
          '<svg width="8" height="8" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><use href="/icons.svg#icon-expand"></use></svg>' +
          '<span>Expand</span>';
        card.insertBefore(expandBtn, bq);
      }

      if (expandBtn && testimonialModal) {
        expandBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          const nameLink = card.querySelector('.testimonial-attr .name a');
          const nameEl = card.querySelector('.testimonial-attr .name');
          const roleEl = card.querySelector('.testimonial-attr .role');
          const contextEl = card.querySelector('.testimonial-attr .context');

          if (testimonialModalQuote && bq) testimonialModalQuote.textContent = bq.textContent;
          if (testimonialModalAuthor) {
            testimonialModalAuthor.textContent = '';
            if (nameLink) {
              testimonialModalAuthor.appendChild(nameLink.cloneNode(true));
            } else if (nameEl) {
              testimonialModalAuthor.textContent = nameEl.textContent;
            }
          }
          if (testimonialModalRole && roleEl) testimonialModalRole.textContent = roleEl.textContent;
          if (testimonialModalContext) {
            if (contextEl && contextEl.textContent) {
              testimonialModalContext.textContent = contextEl.textContent;
              testimonialModalContext.hidden = false;
            } else {
              testimonialModalContext.textContent = '';
              testimonialModalContext.hidden = true;
            }
          }
          testimonialModal.showModal();
        });
      }
    });

    if (testimonialModal && !('closedBy' in HTMLDialogElement.prototype)) {
      const outside = (e, dialog) => {
        const r = dialog.getBoundingClientRect();
        return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
      };
      let pressedOutside = false;
      testimonialModal.addEventListener('pointerdown', (e) => {
        pressedOutside = outside(e, testimonialModal);
      });
      testimonialModal.addEventListener('pointerup', (e) => {
        if (pressedOutside && outside(e, testimonialModal)) testimonialModal.close();
      });
    }

    let resizeTimeout = null;
    window.addEventListener('resize', () => {
      clearTimeout(resizeTimeout);
      resizeTimeout = setTimeout(() => {
        sliderInstances.forEach((s) => s.sync());
        syncMobileExpandButtons();
      }, 100);
    }, { passive: true });

    if (typeof desktopMediaQuery.addEventListener === 'function') {
      desktopMediaQuery.addEventListener('change', () => {
        sliderInstances.forEach((s) => s.sync());
        syncMobileExpandButtons();
      });
    }

    // 7. Testimonials Section Tabs, hidden="until-found" beforematch & Mobile Switcher
    const clientTab = document.getElementById('clientTab');
    const colleagueTab = document.getElementById('colleagueTab');
    const clientPanel = document.getElementById('clientTestimonialsPanel');
    const colleaguePanel = document.getElementById('colleagueTestimonialsPanel');
    const testimonialsBurgerBtn = document.getElementById('testimonialsBurgerBtn');
    const testimonialsActiveHeading = document.getElementById('testimonialsActiveHeading');

    if (clientTab && colleagueTab && clientPanel && colleaguePanel) {
      const tabs = [clientTab, colleagueTab];

      function hidePanel(panel) {
        if (supportsUntilFound) {
          panel.setAttribute('hidden', 'until-found');
        } else {
          panel.hidden = true;
        }
      }

      function activateTestimonialsTab(targetTab, focusTab = false) {
        const isColleague = targetTab === colleagueTab;

        tabs.forEach((tab) => {
          const active = tab === targetTab;
          tab.classList.toggle('is-active', active);
          tab.setAttribute('aria-selected', active ? 'true' : 'false');
          tab.setAttribute('tabindex', active ? '0' : '-1');
        });

        clientPanel.classList.toggle('is-active', !isColleague);
        if (isColleague) {
          hidePanel(clientPanel);
          colleaguePanel.removeAttribute('hidden');
        } else {
          clientPanel.removeAttribute('hidden');
          hidePanel(colleaguePanel);
        }
        colleaguePanel.classList.toggle('is-active', isColleague);

        if (testimonialsActiveHeading) {
          testimonialsActiveHeading.textContent = isColleague
            ? 'Colleagues'
            : 'Client Testimonials';
        }

        if (testimonialsBurgerBtn) {
          testimonialsBurgerBtn.setAttribute(
            'aria-label',
            isColleague ? 'Switch to Client Testimonials' : 'Switch to Colleagues testimonials'
          );
        }

        if (isColleague && colleagueSlider) {
          colleagueSlider.sync();
        } else if (!isColleague && clientSlider) {
          clientSlider.sync();
        }

        requestAnimationFrame(syncMobileExpandButtons);

        if (focusTab) {
          targetTab.focus();
        }
      }

      clientPanel.addEventListener('beforematch', () => activateTestimonialsTab(clientTab, false));
      colleaguePanel.addEventListener('beforematch', () => activateTestimonialsTab(colleagueTab, false));

      tabs.forEach((tab) => {
        tab.addEventListener('click', () => {
          activateTestimonialsTab(tab, false);
        });

        tab.addEventListener('keydown', (e) => {
          const idx = tabs.indexOf(tab);
          if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
            e.preventDefault();
            const nextIdx = e.key === 'ArrowRight'
              ? (idx + 1) % tabs.length
              : (idx - 1 + tabs.length) % tabs.length;
            activateTestimonialsTab(tabs[nextIdx], true);
          } else if (e.key === 'Home') {
            e.preventDefault();
            activateTestimonialsTab(tabs[0], true);
          } else if (e.key === 'End') {
            e.preventDefault();
            activateTestimonialsTab(tabs[tabs.length - 1], true);
          }
        });
      });

      if (testimonialsBurgerBtn) {
        testimonialsBurgerBtn.addEventListener('click', () => {
          const isColleague = colleagueTab.classList.contains('is-active');
          activateTestimonialsTab(isColleague ? clientTab : colleagueTab, false);
        });
      }

      function handleTestimonialsHash() {
        if (window.location.hash === '#colleague-testimonials') {
          activateTestimonialsTab(colleagueTab, false);
          const sec = document.getElementById('testimonials');
          if (sec) sec.scrollIntoView({ behavior: prefersReducedMotion ? 'instant' : 'smooth' });
        }
      }

      handleTestimonialsHash();
      window.addEventListener('hashchange', handleTestimonialsHash);
    }

    // 8. Click-to-Reveal Email & Accessible Copy Button (Spam-Hardened Tier A)
    const revealEmailBtn = document.getElementById('revealEmailBtn');
    let emailRevealPanel = document.getElementById('emailRevealPanel');
    if (revealEmailBtn && !emailRevealPanel) {
      const actionsRow = revealEmailBtn.closest('.connect-buttons, .terms-email-actions') || revealEmailBtn.parentElement;
      if (actionsRow) {
        emailRevealPanel = document.createElement('div');
        emailRevealPanel.className = 'email-reveal';
        emailRevealPanel.id = 'emailRevealPanel';
        emailRevealPanel.hidden = true;
        emailRevealPanel.innerHTML =
          '<div class="email-reveal-card">' +
            '<span class="email-address" id="revealedEmailAddress"></span>' +
            '<div class="email-reveal-actions">' +
              '<span class="copy">' +
                '<button type="button" class="email-action-btn copy-button" id="copyEmailBtn" command="--copy" commandfor="revealedEmailAddress">' +
                  '<svg class="icon icon-copy" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>' +
                  '<svg class="icon icon-check" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.25" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><polyline points="20 6 9 17 4 12"/></svg>' +
                  '<span>Copy<span class="sr-only"> email address</span></span>' +
                '</button>' +
                '<span class="copy-tip" role="status"></span>' +
              '</span>' +
              '<a class="email-action-btn email-mailto-btn" id="openEmailLink">' +
                '<svg class="icon" width="14" height="14" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><use href="/icons.svg#icon-connect"></use></svg>' +
                '<span>Open mail app</span>' +
              '</a>' +
            '</div>' +
          '</div>';
        actionsRow.insertAdjacentElement('afterend', emailRevealPanel);
      }
    }
    const revealedEmailAddress = document.getElementById('revealedEmailAddress');
    const openEmailLink = document.getElementById('openEmailLink');
    const copyEmailBtn = document.getElementById('copyEmailBtn');

    const copyTimers = new WeakMap();
    let lastCopyMessage = '';

    function clearCopyFeedback(button) {
      if (!button) return;
      clearTimeout(copyTimers.get(button));
      button.removeAttribute('data-copied');
      button.removeAttribute('data-failed');
      const tip = button.nextElementSibling;
      if (tip) tip.textContent = '';
    }

    function reportCopy(button, ok) {
      const tip = button.nextElementSibling;
      clearTimeout(copyTimers.get(button));
      button.removeAttribute('data-copied');
      button.removeAttribute('data-failed');
      let message = ok ? 'Copied' : 'Copy failed';
      if (message === lastCopyMessage) message += '\u00A0';
      lastCopyMessage = message;
      if (tip) tip.textContent = '';
      void button.offsetWidth;
      button.setAttribute(ok ? 'data-copied' : 'data-failed', '');
      requestAnimationFrame(() => {
        if (tip) tip.textContent = message;
      });
      copyTimers.set(button, setTimeout(() => {
        button.removeAttribute('data-copied');
        button.removeAttribute('data-failed');
        if (tip) tip.textContent = '';
      }, 2000));
    }

    async function copyTargetText(button, target) {
      const text = target.matches('input, textarea')
        ? target.value
        : target.innerText.trim();
      if (!text) return;
      try {
        await navigator.clipboard.writeText(text);
        reportCopy(button, true);
      } catch {
        reportCopy(button, false);
      }
    }

    // Register only one path (Invoker Commands or click fallback) so a click never copies twice
    if ('CommandEvent' in window) {
      document.addEventListener('command', (event) => {
        if (event.command === '--copy' && event.source && event.target) {
          copyTargetText(event.source, event.target);
        }
      }, true);
    } else {
      document.addEventListener('click', (event) => {
        if (event.defaultPrevented) return;
        const button = event.target.closest('button[command="--copy"]');
        if (!button) return;
        const target = document.getElementById(button.getAttribute('commandfor'));
        if (target) copyTargetText(button, target);
      });
    }

    if (revealEmailBtn && emailRevealPanel && revealedEmailAddress && openEmailLink) {
      let supportsDisplayTransition;
      function canTransitionDisplay() {
        if (supportsDisplayTransition !== undefined) return supportsDisplayTransition;
        if (!window.CSS?.supports?.('transition-behavior', 'allow-discrete') || !document.body) {
          return false;
        }
        const probe = document.createElement('div');
        probe.style.cssText = 'transition: display 1s allow-discrete !important; display: block;';
        document.body.appendChild(probe);
        getComputedStyle(probe).display;
        probe.style.display = 'none';
        supportsDisplayTransition = getComputedStyle(probe).display === 'block';
        probe.remove();
        return supportsDisplayTransition;
      }

      // Encoded address segments decoded strictly on user interaction (never on load)
      const decodeSegment = (codes, mask) =>
        codes.map((n) => String.fromCharCode(n ^ mask)).join('');

      function assembleAddress() {
        const mask = 42;
        const local = [73, 69, 68, 94, 75, 73, 94];
        const domain = [88, 75, 78, 95, 89, 94, 69, 67, 75, 68, 4, 73, 69, 71];
        return decodeSegment(local, mask) + String.fromCharCode(64) + decodeSegment(domain, mask);
      }

      let isEmailOpen = false;

      function showEmailPanel() {
        const address = assembleAddress();
        revealedEmailAddress.textContent = address;
        openEmailLink.setAttribute('href', ['mai', 'lto:'].join('') + address);
        emailRevealPanel.removeAttribute('data-closing');
        emailRevealPanel.hidden = false;
        isEmailOpen = true;
        revealEmailBtn.setAttribute('aria-expanded', 'true');
      }

      async function hideEmailPanel() {
        isEmailOpen = false;
        revealEmailBtn.setAttribute('aria-expanded', 'false');
        clearCopyFeedback(copyEmailBtn);

        if (canTransitionDisplay()) {
          emailRevealPanel.hidden = true;
        } else {
          emailRevealPanel.setAttribute('data-closing', '');
        }

        const animations = typeof emailRevealPanel.getAnimations === 'function'
          ? emailRevealPanel.getAnimations()
          : [];
        if (animations.length > 0) {
          await Promise.race([
            Promise.allSettled(animations.map((a) => a.finished)),
            new Promise((r) => setTimeout(r, 600))
          ]);
        }

        if (emailRevealPanel.hasAttribute('data-closing')) {
          emailRevealPanel.removeAttribute('data-closing');
          emailRevealPanel.hidden = true;
        }

        if (!isEmailOpen && emailRevealPanel.hidden) {
          revealedEmailAddress.textContent = '';
          openEmailLink.removeAttribute('href');
        }
      }

      revealEmailBtn.addEventListener('click', () => {
        if (isEmailOpen) {
          hideEmailPanel();
        } else {
          showEmailPanel();
        }
      });

      const handleEmailEscape = (event) => {
        if (event.key === 'Escape' && isEmailOpen) {
          hideEmailPanel();
          revealEmailBtn.focus();
        }
      };
      revealEmailBtn.addEventListener('keydown', handleEmailEscape);
      emailRevealPanel.addEventListener('keydown', handleEmailEscape);
    }

    // 7. Blog Article Share Native <dialog> Pop-up (placed before Translator early return)
    const shareBtn = document.getElementById('articleShareBtn');
    const shareDialog = document.getElementById('articleShareDialog');
    const shareClose = document.getElementById('articleShareClose');
    const shareCopyBtn = document.getElementById('shareCopyLink');

    if (shareBtn && shareDialog) {
      const getShareData = () => {
        const canonical = document.querySelector('link[rel="canonical"]')?.getAttribute('href');
        const url =
          window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1'
            ? canonical || window.location.href
            : window.location.href;
        const titleEl = document.querySelector('.article-header h1');
        const title = titleEl ? titleEl.textContent.trim() : document.title;
        return { url, copyUrl: window.location.href, title };
      };

      const updateShareLinks = () => {
        const { url, title } = getShareData();
        const encodedUrl = encodeURIComponent(url);
        const encodedTitle = encodeURIComponent(title);
        const encodedWhatsApp = encodeURIComponent(`${title} — ${url}`);

        const li = document.getElementById('shareLinkedIn');
        const x = document.getElementById('shareX');
        const fb = document.getElementById('shareFacebook');
        const wa = document.getElementById('shareWhatsApp');

        if (li) li.href = `https://www.linkedin.com/sharing/share-offsite/?url=${encodedUrl}`;
        if (x) x.href = `https://twitter.com/intent/tweet?text=${encodedTitle}&url=${encodedUrl}`;
        if (fb) fb.href = `https://www.facebook.com/sharer/sharer.php?u=${encodedUrl}`;
        if (wa) wa.href = `https://api.whatsapp.com/send?text=${encodedWhatsApp}`;
      };

      shareBtn.addEventListener('click', () => {
        updateShareLinks();
        if (typeof shareDialog.showModal === 'function') {
          if (!shareDialog.open) {
            shareDialog.showModal();
          }
        } else {
          shareDialog.setAttribute('open', '');
        }
        shareBtn.setAttribute('aria-expanded', 'true');
      });

      shareDialog.addEventListener('close', () => {
        shareBtn.setAttribute('aria-expanded', 'false');
      });

      if (shareClose) {
        shareClose.addEventListener('click', () => {
          if (typeof shareDialog.close === 'function') {
            shareDialog.close();
          } else {
            shareDialog.removeAttribute('open');
            shareBtn.setAttribute('aria-expanded', 'false');
          }
        });
      }

      if (!('closedBy' in HTMLDialogElement.prototype)) {
        const isOutsideDialog = (e) => {
          const r = shareDialog.getBoundingClientRect();
          return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
        };
        let pressedOutsideShare = false;
        shareDialog.addEventListener('pointerdown', (e) => {
          pressedOutsideShare = isOutsideDialog(e);
        });
        shareDialog.addEventListener('pointerup', (e) => {
          if (pressedOutsideShare && isOutsideDialog(e)) shareDialog.close();
        });
      }

      if (shareCopyBtn) {
        let copyResetTimer = null;
        shareCopyBtn.addEventListener('click', async () => {
          const { copyUrl } = getShareData();
          try {
            if (navigator.clipboard && navigator.clipboard.writeText) {
              await navigator.clipboard.writeText(copyUrl);
            } else {
              const ta = document.createElement('textarea');
              ta.value = copyUrl;
              ta.style.position = 'fixed';
              ta.style.opacity = '0';
              document.body.appendChild(ta);
              ta.select();
              document.execCommand('copy');
              document.body.removeChild(ta);
            }
            const copyText = document.getElementById('shareCopyText');
            const copyIconUse = document.querySelector('#shareCopyIcon use');
            shareCopyBtn.classList.add('is-copied');
            if (copyText) copyText.textContent = 'Link Copied!';
            if (copyIconUse) copyIconUse.setAttribute('href', '/icons.svg?v=5.5#icon-check');

            clearTimeout(copyResetTimer);
            copyResetTimer = setTimeout(() => {
              shareCopyBtn.classList.remove('is-copied');
              if (copyText) copyText.textContent = 'Copy Link';
              if (copyIconUse) copyIconUse.setAttribute('href', '/icons.svg?v=5.5#icon-link');
            }, 2200);
          } catch {
            // Clipboard unavailable
          }
        });
      }
    }

    // 8. Discrete Footer On-Demand Translator Bootstrap (Visible on all browsers; Translator API on Chrome desktop)
    const translateControl = document.getElementById('translateControl');
    if (translateControl && !document.getElementById('translateTrigger')) {
      translateControl.innerHTML =
        '<span class="footer-sep" aria-hidden="true">&middot;</span>' +
        '<button type="button" class="footer-translate-btn" id="translateTrigger" popovertarget="translatePopover">' +
          '<svg class="icon" width="14" height="14" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><use href="/icons.svg?v=5.4#icon-translate"></use></svg>' +
          '<span id="translateTriggerLabel">Translate</span>' +
        '</button>';
    }
    if (translateControl && !document.getElementById('translatePopover')) {
      const popoverHost = translateControl.closest('footer') || document.body;
      const popoverEl = document.createElement('div');
      popoverEl.id = 'translatePopover';
      popoverEl.className = 'translate-popover';
      popoverEl.setAttribute('popover', 'auto');
      popoverEl.setAttribute('translate', 'no');
      popoverEl.innerHTML =
        '<div class="translate-popover-header">' +
          '<h2 class="translate-popover-title">Translate page</h2>' +
          '<button type="button" class="translate-popover-close" popovertarget="translatePopover" popovertargetaction="hide" aria-label="Close translate panel">' +
            '<svg class="icon" width="14" height="14" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><use href="/icons.svg?v=5.4#icon-close"></use></svg>' +
          '</button>' +
        '</div>' +
        '<div class="translate-controls" id="translateControls">' +
          '<label class="translate-field-label" for="translateLangSelect">Target language</label>' +
          '<select id="translateLangSelect" class="translate-select">' +
            '<option value="ro">Română</option>' +
            '<option value="fr">Français</option>' +
            '<option value="es">Español</option>' +
            '<option value="de">Deutsch</option>' +
            '<option value="it">Italiano</option>' +
            '<option value="pt">Português</option>' +
            '<option value="nl">Nederlands</option>' +
            '<option value="pl">Polski</option>' +
            '<option value="ja">日本語</option>' +
            '<option value="ar">العربية</option>' +
          '</select>' +
          '<p class="translate-note" id="translateNote">Uses Chrome\u2019s built-in Translator API. Selecting a language and translating will trigger a download in your browser of Google\u2019s latest on-device AI translation pack. Translation runs locally on your device.</p>' +
          '<label class="translate-consent" id="translateConsentWrap">' +
            '<input type="checkbox" id="translateConsent">' +
            '<span>I agree to download Google\u2019s AI translation pack in my browser.</span>' +
          '</label>' +
          '<button type="button" class="translate-apply-btn" id="translateApplyBtn" disabled>Translate page</button>' +
        '</div>' +
        '<p class="translate-note" id="translateUnsupported" hidden>Translate uses Chrome\u2019s built-in AI Translator API and is only available on Chrome desktop.</p>' +
        '<p class="translate-status" id="translateStatus" role="status" aria-live="polite" hidden></p>';
      popoverHost.appendChild(popoverEl);
    }
    const translateTrigger = document.getElementById('translateTrigger');
    const translateTriggerLabel = document.getElementById('translateTriggerLabel');
    const translatePopover = document.getElementById('translatePopover');
    const translateControls = document.getElementById('translateControls');
    const translateUnsupported = document.getElementById('translateUnsupported');
    const translateLangSelect = document.getElementById('translateLangSelect');
    const translateNote = document.getElementById('translateNote');
    const translateConsentWrap = document.getElementById('translateConsentWrap');
    const translateConsent = document.getElementById('translateConsent');
    const translateApplyBtn = document.getElementById('translateApplyBtn');
    const translateStatus = document.getElementById('translateStatus');
    const translateAutoToast = document.getElementById('translateAutoToast');

    if (
      translateControl &&
      translateTrigger &&
      translateTriggerLabel &&
      translatePopover &&
      translateControls &&
      translateUnsupported &&
      translateLangSelect &&
      translateNote &&
      translateConsentWrap &&
      translateConsent &&
      translateApplyBtn &&
      translateStatus
    ) {
      translateControl.hidden = false;

      const setBootstrapStatus = (msg) => {
        translateStatus.textContent = msg;
        translateStatus.hidden = !msg;
      };

      const showUnsupportedMessage = () => {
        translateControls.hidden = true;
        translateUnsupported.hidden = false;
        setBootstrapStatus('');
      };

      const hasTranslatorApi =
        'Translator' in self && typeof self.Translator?.availability === 'function';

      if (!hasTranslatorApi) {
        showUnsupportedMessage();
        return;
      }

      const STORAGE_KEY = 'siteTranslateLang';
      let availabilityChecked = false;
      let translatorModulePromise = null;

      const getSavedLang = () => {
        try {
          return sessionStorage.getItem(STORAGE_KEY);
        } catch {
          return null;
        }
      };

      const clearSavedLang = () => {
        try {
          sessionStorage.removeItem(STORAGE_KEY);
        } catch {
          // Ignore storage errors
        }
      };

      const hasPageCache = (lang) => {
        try {
          return Boolean(sessionStorage.getItem(`siteTranslateCache:${lang}:${location.pathname}`));
        } catch {
          return false;
        }
      };

      const getSelectedOption = () =>
        translateLangSelect.options[translateLangSelect.selectedIndex] || null;

      const syncConsentAndApply = () => {
        const selectedOpt = getSelectedOption();
        const isAvailable = selectedOpt?.dataset.availability === 'available';

        translateNote.hidden = isAvailable;
        translateConsentWrap.hidden = isAvailable;

        if (!selectedOpt || translateLangSelect.disabled) {
          translateApplyBtn.disabled = true;
          return;
        }

        translateApplyBtn.disabled = isAvailable ? false : !translateConsent.checked;
      };

      const getContext = () => ({
        trigger: translateTrigger,
        triggerLabel: translateTriggerLabel,
        popover: translatePopover,
        select: translateLangSelect,
        note: translateNote,
        consentWrap: translateConsentWrap,
        consent: translateConsent,
        applyBtn: translateApplyBtn,
        statusEl: translateStatus,
        autoToast: translateAutoToast,
        syncConsentAndApply,
      });

      translateConsent.addEventListener('change', syncConsentAndApply);
      translateLangSelect.addEventListener('change', async () => {
        const selectedOpt = getSelectedOption();
        if (selectedOpt && !selectedOpt.dataset.availability) {
          try {
            const state = await Translator.availability({
              sourceLanguage: 'en',
              targetLanguage: selectedOpt.value,
            });
            if (state === 'unavailable') {
              selectedOpt.remove();
            } else {
              selectedOpt.dataset.availability = state;
            }
          } catch {
            // Keep existing state if check throws
          }
        }
        syncConsentAndApply();
      });

      translatePopover.addEventListener('beforetoggle', async (event) => {
        if (event.newState !== 'open') return;

        if (!availabilityChecked) {
          availabilityChecked = true;

          for (const opt of Array.from(translateLangSelect.options)) {
            try {
              const state = await Translator.availability({
                sourceLanguage: 'en',
                targetLanguage: opt.value,
              });
              if (state === 'unavailable') {
                opt.remove();
              } else {
                opt.dataset.availability = state;
              }
            } catch {
              opt.remove();
            }
          }

          if (translateLangSelect.options.length === 0) {
            showUnsupportedMessage();
            return;
          }
        } else {
          const selectedOpt = getSelectedOption();
          if (selectedOpt) {
            try {
              const state = await Translator.availability({
                sourceLanguage: 'en',
                targetLanguage: selectedOpt.value,
              });
              if (state !== 'unavailable') {
                selectedOpt.dataset.availability = state;
              }
            } catch {
              // Ignore transient check errors
            }
          }
        }

        syncConsentAndApply();
      });

      translateApplyBtn.addEventListener('click', async () => {
        const selectedOpt = getSelectedOption();
        if (!selectedOpt) return;
        const isAvailable = selectedOpt.dataset.availability === 'available';
        if (!isAvailable && !translateConsent.checked) return;

        translateApplyBtn.disabled = true;
        const isCached = hasPageCache(selectedOpt.value);

        if (translatePopover.matches(':popover-open') && typeof translatePopover.hidePopover === 'function') {
          translatePopover.hidePopover();
        }
        window.scrollTo({ top: 0, behavior: 'instant' });

        if (!isCached && translateAutoToast) {
          translateAutoToast.textContent = 'Loading translator…';
          translateAutoToast.hidden = false;
        } else {
          setBootstrapStatus('Loading translator…');
        }

        try {
          translatorModulePromise ||= import('/js/translator.js?v=1.8');
          const mod = await translatorModulePromise;
          await mod.translatePage({
            ...getContext(),
            targetLanguage: selectedOpt.value,
            isAutoResume: false,
          });
        } catch (err) {
          console.error('Failed to load translator module:', err);
          translatorModulePromise = null;
          if (translateAutoToast) {
            translateAutoToast.textContent = '';
            translateAutoToast.hidden = true;
          }
          syncConsentAndApply();
          setBootstrapStatus('Could not load the translator script. Please try again.');
          if (!translatePopover.matches(':popover-open') && typeof translatePopover.showPopover === 'function') {
            translatePopover.showPopover();
          }
        }
      });

      translateTrigger.addEventListener('click', async (event) => {
        if (translateTrigger.dataset.translated !== 'true') return;
        event.preventDefault();
        if (!translatorModulePromise) return;
        try {
          const mod = await translatorModulePromise;
          mod.revertToEnglish(getContext());
        } catch (err) {
          console.error('Failed to revert translation:', err);
        }
      });

      // Cookie-free cross-page persistence via sessionStorage (only loads translator.js if user previously translated)
      const savedLang = getSavedLang();
      if (savedLang && savedLang !== 'en') {
        (async () => {
          try {
            const state = await Translator.availability({
              sourceLanguage: 'en',
              targetLanguage: savedLang,
            });
            if (state !== 'available') {
              clearSavedLang();
              return;
            }

            if (!hasPageCache(savedLang) && translateAutoToast) {
              translateAutoToast.textContent = 'Translating page…';
              translateAutoToast.hidden = false;
            }

            const matchingOpt = Array.from(translateLangSelect.options).find(
              (o) => o.value === savedLang
            );
            if (matchingOpt) {
              translateLangSelect.value = savedLang;
              matchingOpt.dataset.availability = 'available';
              syncConsentAndApply();
            }

            translatorModulePromise ||= import('/js/translator.js?v=1.8');
            const mod = await translatorModulePromise;
            await mod.translatePage({
              ...getContext(),
              targetLanguage: savedLang,
              isAutoResume: true,
            });
          } catch (err) {
            console.error('Auto-resume translation failed:', err);
            if (translateAutoToast) {
              translateAutoToast.textContent = '';
              translateAutoToast.hidden = true;
            }
            clearSavedLang();
          }
        })();
      }
    }
  });
})();
