import { useEffect } from 'react';
import { motion, useMotionValue, useReducedMotion, useSpring, useTransform } from 'motion/react';
import heroPortrait from './assets/photos/hero-portrait.webp';
import calcFlatlay from './assets/photos/calc-flatlay.webp';
import rupeesHands from './assets/photos/rupees-hands.webp';
import notesCollage from './assets/photos/notes-collage.webp';

const EASE_EDITORIAL = [0.22, 1, 0.36, 1] as const;

export function WelcomeCollage() {
  const prefersReduced = useReducedMotion();
  const pointerX = useMotionValue(0);
  const pointerY = useMotionValue(0);
  const springX = useSpring(pointerX, { stiffness: 120, damping: 24, mass: 0.6 });
  const springY = useSpring(pointerY, { stiffness: 120, damping: 24, mass: 0.6 });

  const portraitX = useTransform(springX, [-1, 1], [-10, 10]);
  const portraitY = useTransform(springY, [-1, 1], [-8, 8]);
  const rupeeX = useTransform(springX, [-1, 1], [-18, 18]);
  const rupeeY = useTransform(springY, [-1, 1], [10, -10]);
  const calcX = useTransform(springX, [-1, 1], [12, -12]);
  const calcY = useTransform(springY, [-1, 1], [-10, 10]);
  const notesX = useTransform(springX, [-1, 1], [20, -20]);
  const notesY = useTransform(springY, [-1, 1], [12, -12]);

  useEffect(() => {
    if (prefersReduced) return;
    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return;
      const nx = (e.clientX / Math.max(window.innerWidth, 1)) * 2 - 1;
      const ny = (e.clientY / Math.max(window.innerHeight, 1)) * 2 - 1;
      pointerX.set(nx);
      pointerY.set(ny);
    };
    const onLeave = () => {
      pointerX.set(0);
      pointerY.set(0);
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    window.addEventListener('pointerleave', onLeave);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerleave', onLeave);
    };
  }, [prefersReduced, pointerX, pointerY]);

  return (
    <motion.div
      className="collage-stage"
      aria-hidden="true"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0, scale: 0.96, y: -12, transition: { duration: 0.28, ease: EASE_EDITORIAL } }}
      transition={{ duration: 0.3 }}
    >
      {/* Left rail: editorial B&W human portrait + Indian rupee cutout */}
      <div className="collage-rail collage-left">
        <motion.figure
          className="collage-piece piece-portrait"
          style={prefersReduced ? undefined : { x: portraitX, y: portraitY }}
          initial={prefersReduced ? false : { opacity: 0, rotate: -6, scale: 0.94, y: 12 }}
          animate={{ opacity: 1, rotate: -3.2, scale: 1, y: 0 }}
          whileHover={prefersReduced ? undefined : { rotate: -0.6, scale: 1.03 }}
          transition={{ duration: 0.64, delay: 0.08, ease: EASE_EDITORIAL }}
        >
          <span className="cutout-back back-violet" />
          <span className="tape-strip tape-lime" />
          <motion.div
            className="photo-frame portrait-frame"
            initial={prefersReduced ? false : { clipPath: 'inset(18% 0% 0% 0% round 20px)' }}
            animate={{ clipPath: 'inset(0% 0% 0% 0% round 20px)' }}
            transition={{ duration: 0.66, delay: 0.1, ease: EASE_EDITORIAL }}
          >
            <img src={heroPortrait} alt="" decoding="async" draggable={false} />
          </motion.div>
          <figcaption className="photo-note">real answers</figcaption>
        </motion.figure>

        <motion.figure
          className="collage-piece piece-rupees"
          style={prefersReduced ? undefined : { x: rupeeX, y: rupeeY }}
          initial={prefersReduced ? false : { opacity: 0, rotate: 9, scale: 0.92, y: 14 }}
          animate={{ opacity: 1, rotate: 4.5, scale: 1, y: 0 }}
          whileHover={prefersReduced ? undefined : { rotate: 0.5, scale: 1.05 }}
          transition={{ duration: 0.6, delay: 0.22, ease: EASE_EDITORIAL }}
        >
          <motion.div
            className="photo-frame rupee-frame"
            initial={prefersReduced ? false : { clipPath: 'inset(0% 22% 0% 0% round 15px)' }}
            animate={{ clipPath: 'inset(0% 0% 0% 0% round 15px)' }}
            transition={{ duration: 0.6, delay: 0.24, ease: EASE_EDITORIAL }}
          >
            <img src={rupeesHands} alt="" decoding="async" draggable={false} />
          </motion.div>
          <figcaption className="photo-pill pill-ink">₹FY25</figcaption>
        </motion.figure>
      </div>

      {/* Right rail: warm cream calculator flat-lay + coral banknote studio collage */}
      <div className="collage-rail collage-right">
        <motion.figure
          className="collage-piece piece-calc"
          style={prefersReduced ? undefined : { x: calcX, y: calcY }}
          initial={prefersReduced ? false : { opacity: 0, rotate: 7, scale: 0.94, y: -10 }}
          animate={{ opacity: 1, rotate: 3.2, scale: 1, y: 0 }}
          whileHover={prefersReduced ? undefined : { rotate: 0.4, scale: 1.035 }}
          transition={{ duration: 0.64, delay: 0.14, ease: EASE_EDITORIAL }}
        >
          <span className="cutout-back back-sky" />
          <motion.div
            className="photo-frame calc-frame"
            initial={prefersReduced ? false : { clipPath: 'inset(0% 0% 20% 0% round 18px)' }}
            animate={{ clipPath: 'inset(0% 0% 0% 0% round 18px)' }}
            transition={{ duration: 0.66, delay: 0.16, ease: EASE_EDITORIAL }}
          >
            <img src={calcFlatlay} alt="" decoding="async" draggable={false} />
          </motion.div>
        </motion.figure>

        <motion.figure
          className="collage-piece piece-notes"
          style={prefersReduced ? undefined : { x: notesX, y: notesY }}
          initial={prefersReduced ? false : { opacity: 0, rotate: -9, scale: 0.9, y: 14 }}
          animate={{ opacity: 1, rotate: -4.2, scale: 1, y: 0 }}
          whileHover={prefersReduced ? undefined : { rotate: -0.5, scale: 1.05 }}
          transition={{ duration: 0.62, delay: 0.28, ease: EASE_EDITORIAL }}
        >
          <span className="tape-strip tape-violet" />
          <motion.div
            className="photo-frame notes-frame"
            initial={prefersReduced ? false : { clipPath: 'inset(16% 0% 0% 14% round 18px)' }}
            animate={{ clipPath: 'inset(0% 0% 0% 0% round 18px)' }}
            transition={{ duration: 0.62, delay: 0.3, ease: EASE_EDITORIAL }}
          >
            <img src={notesCollage} alt="" decoding="async" draggable={false} />
          </motion.div>
          <figcaption className="photo-pill pill-lime">cited</figcaption>
        </motion.figure>
      </div>
    </motion.div>
  );
}

/** Compact mobile/tablet photographic diptych shown directly above the headline when viewport is narrow. */
export function MobileWelcomePhotos() {
  const prefersReduced = useReducedMotion();
  return (
    <motion.div
      className="mobile-collage"
      aria-hidden="true"
      initial={prefersReduced ? false : { opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -10, scale: 0.96, transition: { duration: 0.24, ease: EASE_EDITORIAL } }}
      transition={{ duration: 0.45, ease: EASE_EDITORIAL }}
    >
      <div className="mobile-photo mp-portrait">
        <span className="cutout-back back-violet" />
        <div className="photo-frame">
          <img src={heroPortrait} alt="" decoding="async" draggable={false} />
        </div>
      </div>
      <div className="mobile-photo mp-notes">
        <div className="photo-frame">
          <img src={notesCollage} alt="" decoding="async" draggable={false} />
        </div>
      </div>
    </motion.div>
  );
}
