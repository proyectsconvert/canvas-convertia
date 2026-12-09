import { motion } from "framer-motion";
import { Check, Lightbulb, Sparkle } from "lucide-react";

export function BookArt({ paused = false }: { paused?: boolean }) {
  void paused; const reduce = true; // Ilustración estática (sin animaciones en bucle)
  const float = (d = 0, y = 8) =>
    reduce ? {} : { animate: { y: [0, -y, 0] }, transition: { duration: 4, repeat: Infinity, ease: "easeInOut" as const, delay: d } };

  return (
    <div className="relative aspect-square w-full">
      <motion.div
        className="absolute inset-[8%] rounded-full border border-dashed border-primary/30"
        animate={reduce ? {} : { rotate: 360 }}
        transition={{ duration: 60, repeat: Infinity, ease: "linear" }}
      >
        <span className="absolute left-[70%] top-[2%] h-2.5 w-2.5 rounded-full bg-gold" />
        <span className="absolute bottom-[10%] left-[18%] h-2 w-2 rounded-full bg-primary/60" />
      </motion.div>
      <motion.svg viewBox="0 0 240 170" className="absolute left-[12%] top-[26%] w-[76%]" {...float(0, 6)}>
        <path d="M10 40 L120 60 L230 40 L230 150 L120 165 L10 150 Z" fill="var(--deep)" />
        <path d="M18 30 Q70 20 118 50 L118 152 Q70 125 18 138 Z" fill="var(--surface)" stroke="var(--sage)" />
        <path d="M222 30 Q170 20 122 50 L122 152 Q170 125 222 138 Z" fill="var(--surface)" stroke="var(--sage)" />
        {[60, 78, 96].map((y) => (
          <path key={y} d={`M35 ${y} Q65 ${y - 10} 100 ${y + 2}`} stroke="var(--sage)" strokeWidth="5" fill="none" strokeLinecap="round" />
        ))}
        {[70, 88].map((y) => (
          <path key={y} d={`M140 ${y} Q170 ${y - 10} 205 ${y}`} stroke="var(--sage)" strokeWidth="5" fill="none" strokeLinecap="round" />
        ))}
        <path d="M168 26 L192 22 L192 60 L180 52 L168 62 Z" fill="var(--gold)" />
      </motion.svg>
      <motion.div className="absolute left-[4%] top-[14%] grid h-14 w-14 place-items-center rounded-2xl bg-surface shadow-soft" {...float(0.6, 10)}>
        <Lightbulb className="h-7 w-7 text-gold" />
      </motion.div>
      <motion.div className="absolute right-[6%] top-[10%] grid h-14 w-14 place-items-center rounded-full bg-primary shadow-soft" {...float(1.2, 10)}>
        <Check className="h-7 w-7 text-primary-foreground" />
      </motion.div>
      <motion.div className="absolute left-[24%] top-[14%]" animate={reduce ? {} : { rotate: [0, 20, 0], scale: [1, 1.15, 1] }} transition={{ duration: 3, repeat: Infinity }}>
        <Sparkle className="h-8 w-8 fill-gold text-gold" />
      </motion.div>
      <motion.div className="absolute bottom-[26%] right-[4%]" animate={reduce ? {} : { scale: [1, 1.3, 1] }} transition={{ duration: 2.4, repeat: Infinity, delay: 0.5 }}>
        <Sparkle className="h-6 w-6 fill-gold text-gold" />
      </motion.div>
    </div>
  );
}
