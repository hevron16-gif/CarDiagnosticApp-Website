/**
 * АвтоДиагностика AI — Landing Page
 * Smooth scroll, nav highlight, mobile menu, animations
 */

document.addEventListener('DOMContentLoaded', () => {
    initNavScroll();
    initMobileMenu();
    initSmoothScroll();
    initScrollReveal();
    initStatsCounter();
});

// Sticky nav background
function initNavScroll() {
    const nav = document.getElementById('nav');
    if (!nav) return;

    window.addEventListener('scroll', () => {
        if (window.scrollY > 20) {
            nav.classList.add('scrolled');
        } else {
            nav.classList.remove('scrolled');
        }
    });
}

// Mobile menu
function initMobileMenu() {
    const toggle = document.getElementById('mobileToggle');
    const links = document.querySelector('.nav-links');
    if (!toggle || !links) return;

    toggle.addEventListener('click', () => {
        links.classList.toggle('open');
    });

    // Close menu on link click
    links.querySelectorAll('a').forEach(link => {
        link.addEventListener('click', () => {
            links.classList.remove('open');
        });
    });
}

// Smooth scroll for anchor links
function initSmoothScroll() {
    document.querySelectorAll('a[href^="#"]').forEach(anchor => {
        anchor.addEventListener('click', (e) => {
            const href = anchor.getAttribute('href');
            if (href === '#') return;
            
            const target = document.querySelector(href);
            if (target) {
                e.preventDefault();
                target.scrollIntoView({
                    behavior: 'smooth',
                    block: 'start'
                });
            }
        });
    });
}

// Scroll-triggered reveal animations
function initScrollReveal() {
    const observer = new IntersectionObserver((entries) => {
        entries.forEach(entry => {
            if (entry.isIntersecting) {
                entry.target.classList.add('fade-in');
                observer.unobserve(entry.target);
            }
        });
    }, {
        threshold: 0.1,
        rootMargin: '0px 0px -40px 0px'
    });

    // Animate feature cards
    document.querySelectorAll('.feature-card').forEach((card, i) => {
        card.classList.add(`delay-${(i % 4) + 1}`);
        observer.observe(card);
    });

    // Animate car cards
    document.querySelectorAll('.car-card').forEach((card, i) => {
        card.classList.add(`delay-${(i % 3) + 1}`);
        observer.observe(card);
    });

    // Animate steps
    document.querySelectorAll('.step').forEach((step, i) => {
        step.classList.add(`delay-${i + 1}`);
        observer.observe(step);
    });

    // Animate download cards
    document.querySelectorAll('.download-card').forEach((card, i) => {
        card.classList.add(`delay-${i + 1}`);
        observer.observe(card);
    });
}

// Animated counter for stats (runs once on load)
function initStatsCounter() {
    const stats = document.querySelectorAll('.stat-number');
    
    const observer = new IntersectionObserver((entries) => {
        entries.forEach(entry => {
            if (entry.isIntersecting) {
                observer.unobserve(entry.target);
                // Stats already have their final values in HTML
                entry.target.style.opacity = '1';
            }
        });
    }, { threshold: 0.5 });

    stats.forEach(stat => {
        stat.style.opacity = '0';
        stat.style.transition = 'opacity 0.6s ease';
        observer.observe(stat);
    });

    // Fade them in immediately too (fallback)
    setTimeout(() => {
        stats.forEach(stat => {
            stat.style.opacity = '1';
        });
    }, 600);
}

// Parallax effect for hero floating elements
document.addEventListener('mousemove', (e) => {
    const floating = document.querySelectorAll('.hero-floating');
    if (!floating.length) return;

    const x = (e.clientX / window.innerWidth - 0.5) * 20;
    const y = (e.clientY / window.innerHeight - 0.5) * 20;

    floating.forEach((el, i) => {
        const factor = i === 0 ? 1 : -1;
        el.style.transform = `translate(${x * factor}px, ${y * factor}px)`;
    });
});
