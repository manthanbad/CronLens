export const spring = { type: 'spring', stiffness: 320, damping: 32 }
export const fade = { duration: 0.19, ease: [0.22, 1, 0.36, 1] }
export const enter = {
  initial: { opacity: 0, y: 8 },
  animate: { opacity: 1, y: 0 },
  exit: { opacity: 0, y: -4 },
  transition: fade,
}
