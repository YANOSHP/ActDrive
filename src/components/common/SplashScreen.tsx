import React, { useEffect, useState, useRef } from 'react'
import { ShieldCheck, Sparkles } from 'lucide-react'

interface SplashScreenProps {
  onFinish?: () => void
  minDurationMs?: number
  isReady?: boolean
}

export const SplashScreen: React.FC<SplashScreenProps> = ({
  onFinish,
  minDurationMs = 3000,
  isReady = true,
}) => {
  const [fadingOut, setFadingOut] = useState(false)
  const [progress, setProgress] = useState(8)
  const [interactiveTilt, setInteractiveTilt] = useState<{ x: number; y: number }>({ x: 0, y: 0 })
  const containerRef = useRef<HTMLDivElement>(null)

  // Smooth progress bar pacing mapped exactly to 3.0s
  useEffect(() => {
    const startTime = Date.now()
    const progressInterval = setInterval(() => {
      const elapsed = Date.now() - startTime
      const fraction = Math.min(1, elapsed / (minDurationMs - 400))
      // Ease out cubic progress curve
      const eased = Math.round(100 * (1 - Math.pow(1 - fraction, 3)))
      setProgress(Math.min(98, Math.max(8, eased)))
    }, 50)

    const timer = setTimeout(() => {
      if (isReady) {
        setProgress(100)
        setFadingOut(true)
        const exitTimer = setTimeout(() => {
          onFinish?.()
        }, 500) // smooth exit fade
        return () => clearTimeout(exitTimer)
      }
    }, minDurationMs)

    return () => {
      clearInterval(progressInterval)
      clearTimeout(timer)
    }
  }, [minDurationMs, isReady, onFinish])

  // Optional subtle interactive 3D parallax on mouse/touch move
  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!containerRef.current) return
    const rect = containerRef.current.getBoundingClientRect()
    const xRatio = (e.clientX - rect.left) / rect.width - 0.5
    const yRatio = (e.clientY - rect.top) / rect.height - 0.5
    setInteractiveTilt({
      x: -yRatio * 16, // rotateX
      y: xRatio * 16, // rotateY
    })
  }

  const handleMouseLeave = () => {
    setInteractiveTilt({ x: 0, y: 0 })
  }

  return (
    <div
      ref={containerRef}
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      className={`fixed inset-0 z-[9999] flex flex-col items-center justify-between px-6 py-10 bg-[#e5eee3] select-none transition-all duration-500 ease-out overflow-hidden ${
        fadingOut ? 'opacity-0 scale-102 pointer-events-none' : 'opacity-100 scale-100'
      }`}
      style={{
        backgroundImage: `
          radial-gradient(circle at 50% 18%, rgba(255, 255, 255, 0.9) 0%, transparent 60%),
          radial-gradient(circle at 15% 85%, rgba(218, 248, 60, 0.28) 0%, transparent 50%),
          radial-gradient(circle at 85% 75%, rgba(189, 229, 27, 0.2) 0%, transparent 45%),
          linear-gradient(180deg, rgba(235, 245, 233, 0.7) 0%, rgba(225, 238, 222, 0.92) 100%)
        `,
        perspective: '1200px',
      }}
    >
      {/* Background Animated Halo Waves */}
      <div className="absolute inset-0 pointer-events-none flex items-center justify-center">
        <div className="w-[320px] h-[320px] sm:w-[420px] sm:h-[420px] rounded-full border border-[#daf83c]/30 animate-halo-1" />
        <div className="w-[300px] h-[300px] sm:w-[400px] sm:h-[400px] rounded-full border border-white/60 animate-halo-2" />
        <div className="w-80 h-80 rounded-full bg-gradient-to-tr from-[#daf83c]/20 via-[#bde51b]/15 to-transparent blur-3xl animate-pulse" />
      </div>

      {/* Top Brand Bar */}
      <div className="w-full flex items-center justify-between max-w-sm pt-1 relative z-10">
        <div className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/70 border border-white/90 shadow-2xs backdrop-blur-md">
          <Sparkles size={12} className="text-[#84cc16]" />
          <span className="text-[10px] uppercase tracking-widest text-[#243525] font-bold">
            ActDrive Mobility
          </span>
        </div>
        <span className="text-[10px] font-mono text-[#526353] font-semibold bg-white/50 px-2 py-0.5 rounded-full border border-white/80">
          v2.0
        </span>
      </div>

      {/* Center 3D Floating Medallion & Title */}
      <div className="flex flex-col items-center text-center max-w-sm relative z-10 my-auto">
        {/* 3D Perspective Box */}
        <div
          className="relative mb-6"
          style={{
            transformStyle: 'preserve-3d',
            transform: `rotateX(${interactiveTilt.x}deg) rotateY(${interactiveTilt.y}deg)`,
            transition: 'transform 0.15s ease-out',
          }}
        >
          {/* 3D Floating Medallion with CSS float */}
          <div className="relative animate-float-3d">
            {/* Outer Glowing Metallic Rim */}
            <div
              className="relative w-44 h-44 sm:w-52 sm:h-52 rounded-full p-1.5 shadow-2xl ring-2 ring-white/95"
              style={{
                background:
                  'linear-gradient(135deg, rgba(255, 255, 255, 0.98) 0%, rgba(218, 248, 60, 0.45) 50%, rgba(20, 34, 22, 0.25) 100%)',
                boxShadow:
                  '0 25px 50px -10px rgba(20, 34, 22, 0.28), 0 0 40px 4px rgba(218, 248, 60, 0.35), inset 0 2px 4px #fff, inset 0 -2px 4px rgba(0,0,0,0.2)',
              }}
            >
              {/* Logo Image */}
              <div className="w-full h-full rounded-full overflow-hidden relative shadow-inner">
                <img
                  src="/images/actdrive-logo.jpg"
                  alt="ActDrive - Verified Drivers for Your Own Car"
                  className="w-full h-full object-cover select-none"
                  loading="eager"
                  draggable={false}
                />

                {/* Specular Light Sweep Animation across glass face */}
                <div className="absolute inset-0 pointer-events-none overflow-hidden rounded-full">
                  <div
                    className="w-full h-full animate-specular"
                    style={{
                      background:
                        'linear-gradient(90deg, transparent 0%, rgba(255, 255, 255, 0.75) 50%, transparent 100%)',
                    }}
                  />
                </div>

                {/* Subtle Inner Lens Vignette */}
                <div
                  className="absolute inset-0 pointer-events-none rounded-full"
                  style={{
                    boxShadow: 'inset 0 0 16px rgba(20, 34, 22, 0.25)',
                  }}
                />
              </div>
            </div>
          </div>

          {/* 3D Dynamic Floor Shadow in Sync */}
          <div className="w-36 h-5 mx-auto mt-3 rounded-[50%] bg-[#142216]/25 blur-md animate-shadow-3d pointer-events-none" />
        </div>

        {/* Brand Name Typography */}
        <h1 className="text-3xl sm:text-4xl font-black text-[#142216] tracking-tight mb-1 flex items-center justify-center gap-1 drop-shadow-xs">
          <span>Act</span>
          <span className="text-[#3b5e1b]">Drive</span>
        </h1>

        {/* Tagline */}
        <p className="text-xs sm:text-sm font-bold text-[#526353] tracking-wide mb-6">
          Your Car • Our Verified Driver
        </p>

        {/* 3D Liquid Capsule Loading Progress Bar */}
        <div className="w-52 h-2.5 rounded-full bg-white/80 border border-white p-0.5 shadow-sm overflow-hidden backdrop-blur-md">
          <div
            className="h-full rounded-full bg-gradient-to-r from-[#bde51b] via-[#daf83c] to-[#99cf16] transition-all duration-100 ease-out shadow-xs"
            style={{ width: `${progress}%` }}
          />
        </div>

        <div className="flex items-center justify-between w-52 mt-1.5 px-0.5">
          <span className="text-[10px] text-[#6e806f] font-medium font-mono">
            {progress < 100 ? 'Starting securely…' : 'Ready!'}
          </span>
          <span className="text-[10px] font-bold text-[#142216] font-mono">
            {progress}%
          </span>
        </div>
      </div>

      {/* Bottom Trust Badge */}
      <div className="flex items-center gap-2 px-4 py-2 rounded-full bg-white/75 border border-white shadow-xs backdrop-blur-md relative z-10 transition-all hover:scale-102">
        <ShieldCheck size={16} className="text-[#558b2f]" />
        <span className="text-xs font-bold text-[#142216]">
          100% Background-Checked Drivers
        </span>
      </div>
    </div>
  )
}

export default SplashScreen
