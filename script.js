// ================================
// Navigation
// ================================
const nav = document.getElementById('nav');
const navToggle = document.getElementById('navToggle');
const mobileMenu = document.getElementById('mobileMenu');

// Scroll detection for nav background
let lastScroll = 0;

window.addEventListener('scroll', () => {
    const currentScroll = window.pageYOffset;
    
    if (currentScroll > 50) {
        nav.classList.add('scrolled');
    } else {
        nav.classList.remove('scrolled');
    }
    
    lastScroll = currentScroll;
});

// Mobile menu toggle
navToggle.addEventListener('click', () => {
    navToggle.classList.toggle('active');
    mobileMenu.classList.toggle('active');
    document.body.style.overflow = mobileMenu.classList.contains('active') ? 'hidden' : '';
});

// Close mobile menu on link click
document.querySelectorAll('.mobile-menu-links a').forEach(link => {
    link.addEventListener('click', () => {
        navToggle.classList.remove('active');
        mobileMenu.classList.remove('active');
        document.body.style.overflow = '';
    });
});

// ================================
// Smooth Scrolling
// ================================
document.querySelectorAll('a[href^="#"]').forEach(anchor => {
    anchor.addEventListener('click', function (e) {
        e.preventDefault();
        const target = document.querySelector(this.getAttribute('href'));
        
        if (target) {
            const headerOffset = 80;
            const elementPosition = target.getBoundingClientRect().top;
            const offsetPosition = elementPosition + window.pageYOffset - headerOffset;

            window.scrollTo({
                top: offsetPosition,
                behavior: 'smooth'
            });
        }
    });
});

// ================================
// Scroll Animations (Intersection Observer)
// ================================
const observerOptions = {
    root: null,
    rootMargin: '0px',
    threshold: 0.1
};

const observer = new IntersectionObserver((entries) => {
    entries.forEach(entry => {
        if (entry.isIntersecting) {
            entry.target.classList.add('visible');
            // Optionally unobserve after animation
            // observer.unobserve(entry.target);
        }
    });
}, observerOptions);

// Observe all elements with animate-on-scroll class
document.querySelectorAll('.animate-on-scroll').forEach(el => {
    observer.observe(el);
});

// ================================
// Form Handling
// ================================
const contactForm = document.querySelector('.contact-form');

if (contactForm) {
    const submitBtn = contactForm.querySelector('button[type="submit"]');
    const originalText = submitBtn.innerHTML;
    const errorEl = contactForm.querySelector('.form-error');
    const successEl = document.querySelector('.form-success');
    const resetBtn = successEl ? successEl.querySelector('.form-reset') : null;
    const fallbackEmail = 'iezuri22@gmail.com';

    const showError = (message) => {
        if (!errorEl) return;
        errorEl.innerHTML = '';
        errorEl.append(`${message} You can also email me directly at `);
        const link = document.createElement('a');
        link.href = `mailto:${fallbackEmail}`;
        link.textContent = fallbackEmail;
        errorEl.append(link, '.');
        errorEl.hidden = false;
    };

    contactForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        if (errorEl) errorEl.hidden = true;

        // Show loading state
        submitBtn.innerHTML = `
            <span>Sending...</span>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="spin">
                <path d="M12 2v4M12 18v4M4.93 4.93l2.83 2.83M16.24 16.24l2.83 2.83M2 12h4M18 12h4M4.93 19.07l2.83-2.83M16.24 7.76l2.83-2.83"/>
            </svg>
        `;
        submitBtn.disabled = true;

        try {
            const response = await fetch(contactForm.action, {
                method: 'POST',
                body: new FormData(contactForm),
                headers: { 'Accept': 'application/json' }
            });

            if (response.ok) {
                contactForm.reset();
                if (successEl) {
                    contactForm.hidden = true;
                    successEl.hidden = false;
                    successEl.focus();
                }
            } else {
                let message = 'Something went wrong sending your message.';
                try {
                    const data = await response.json();
                    if (data && Array.isArray(data.errors) && data.errors.length) {
                        message = 'There was a problem: ' + data.errors.map(err => err.message).join(', ') + '.';
                    }
                } catch (_) { /* non-JSON response */ }
                showError(message);
            }
        } catch (err) {
            showError('Your message could not be sent. Please check your connection and try again.');
        } finally {
            submitBtn.innerHTML = originalText;
            submitBtn.disabled = false;
        }
    });

    if (resetBtn) {
        resetBtn.addEventListener('click', () => {
            successEl.hidden = true;
            contactForm.hidden = false;
            contactForm.querySelector('input, select, textarea').focus();
        });
    }
}

// Add spin animation for loading state
const style = document.createElement('style');
style.textContent = `
    @keyframes spin {
        from { transform: rotate(0deg); }
        to { transform: rotate(360deg); }
    }
    .spin {
        animation: spin 1s linear infinite;
    }
`;
document.head.appendChild(style);

// ================================
// Cursor Glow Effect (Optional Enhancement)
// ================================
const heroSection = document.querySelector('.hero');

if (heroSection && window.matchMedia('(pointer: fine)').matches) {
    heroSection.addEventListener('mousemove', (e) => {
        const glow = heroSection.querySelector('.hero-glow');
        if (glow) {
            const rect = heroSection.getBoundingClientRect();
            const x = e.clientX - rect.left;
            const y = e.clientY - rect.top;
            
            glow.style.left = `${x}px`;
            glow.style.top = `${y}px`;
            glow.style.transform = 'translate(-50%, -50%)';
        }
    });
}

// ================================
// Performance: Throttle scroll events
// ================================
function throttle(func, wait) {
    let timeout = null;
    let previous = 0;
    
    return function executedFunction(...args) {
        const now = Date.now();
        const remaining = wait - (now - previous);
        
        if (remaining <= 0 || remaining > wait) {
            if (timeout) {
                clearTimeout(timeout);
                timeout = null;
            }
            previous = now;
            func.apply(this, args);
        } else if (!timeout) {
            timeout = setTimeout(() => {
                previous = Date.now();
                timeout = null;
                func.apply(this, args);
            }, remaining);
        }
    };
}

// ================================
// Initialize on DOM Load
// ================================
document.addEventListener('DOMContentLoaded', () => {
    // Add loaded class for any CSS transitions that should wait for page load
    document.body.classList.add('loaded');
    
    // Trigger initial scroll check for nav
    if (window.pageYOffset > 50) {
        nav.classList.add('scrolled');
    }
});

// ================================
// Prevent FOUC (Flash of Unstyled Content)
// ================================
window.addEventListener('load', () => {
    document.body.style.visibility = 'visible';
});
