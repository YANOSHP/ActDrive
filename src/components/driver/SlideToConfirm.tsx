import React, { useState, useRef, useEffect, useCallback } from 'react'
import { ChevronRight, Check, Lock, Loader2 } from 'lucide-react'

export interface SlideToConfirmProps {
  label: string
  variant?: 'arrival' | 'start' | 'complete'
  isLocked?: boolean
  lockedReason?: string
  isLoading?: boolean
  onConfirm: () => Promise<void> | void
  className?: string
}

export function SlideToConfirm({
  label,
  variant = 'start',
  isLocked = false,
  lockedReason,
  isLoading = false,
  onConfirm,
  className = '',
}: SlideToConfirmProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const [dragProgress, setDragProgress] = useState(0) // 0 to 1
  const [isDragging, setIsDragging] = useState(false)
  const [isSuccess, setIsSuccess] = useState(false)
  const dragStartXRef = useRef(0)
  const maxDragWidthRef = useRef(0)

  // Variant themes
  const theme = {
    arrival: {
      bg: 'bg-blue-950/20 border-blue-400/40 text-blue-900',
      track: 'bg-gradient-to-r from-blue-500/20 to-blue-600/30',
      thumb: 'bg-blue-600 text-white shadow-[0_4px_16px_rgba(37,99,235,0.4)]',
      success: 'bg-blue-600 text-white',
    },
    start: {
      bg: 'bg-[#daf83c]/15 border-[#daf83c]/50 text-[#15220f]',
      track: 'bg-gradient-to-r from-[#daf83c]/30 to-[#a3e635]/40',
      thumb: 'bg-[#15220f] text-[#daf83c] shadow-[0_4px_16px_rgba(21,34,15,0.3)]',
      success: 'bg-[#15220f] text-[#daf83c]',
    },
    complete: {
      bg: 'bg-emerald-950/15 border-emerald-400/40 text-emerald-950',
      track: 'bg-gradient-to-r from-emerald-500/20 to-emerald-600/30',
      thumb: 'bg-emerald-600 text-white shadow-[0_4px_16px_rgba(5,150,105,0.4)]',
      success: 'bg-emerald-600 text-white',
    },
  }[variant]

  const resetSlider = useCallback(() => {
    setIsDragging(false)
    setDragProgress(0)
  }, [])

  const triggerConfirm = useCallback(async () => {
    try {
      await onConfirm()
      setIsSuccess(true)
      setTimeout(() => {
        setIsSuccess(false)
        resetSlider()
      }, 1500)
    } catch {
      resetSlider()
    }
  }, [onConfirm, resetSlider])

  // Mouse / Touch handlers
  const handleTouchStart = (e: React.TouchEvent | React.MouseEvent) => {
    if (isLocked || isLoading || isSuccess) return

    const clientX = 'touches' in e ? e.touches[0].clientX : e.clientX
    dragStartXRef.current = clientX

    if (containerRef.current) {
      // Thumb width is 52px, so max travel is container width - 56px
      maxDragWidthRef.current = Math.max(containerRef.current.clientWidth - 56, 1)
    }
    setIsDragging(true)
  }

  useEffect(() => {
    const handleMove = (e: TouchEvent | MouseEvent) => {
      if (!isDragging) return
      const clientX = 'touches' in e ? e.touches[0].clientX : e.clientX
      const delta = clientX - dragStartXRef.current
      const progress = Math.min(Math.max(delta / maxDragWidthRef.current, 0), 1)
      setDragProgress(progress)
    }

    const handleEnd = () => {
      if (!isDragging) return
      setIsDragging(false)

      // Swipe threshold is 85%
      if (dragProgress >= 0.85) {
        setDragProgress(1)
        triggerConfirm()
      } else {
        setDragProgress(0)
      }
    }

    if (isDragging) {
      window.addEventListener('mousemove', handleMove)
      window.addEventListener('mouseup', handleEnd)
      window.addEventListener('touchmove', handleMove)
      window.addEventListener('touchend', handleEnd)
    }

    return () => {
      window.removeEventListener('mousemove', handleMove)
      window.removeEventListener('mouseup', handleEnd)
      window.removeEventListener('touchmove', handleMove)
      window.removeEventListener('touchend', handleEnd)
    }
  }, [isDragging, dragProgress, triggerConfirm])

  const thumbOffset = dragProgress * (maxDragWidthRef.current || 200)

  return (
    <div className={`w-full select-none ${className}`}>
      {/* Slider Track */}
      <div
        ref={containerRef}
        className={`relative h-14 w-full rounded-full border p-1 overflow-hidden transition-all duration-200 backdrop-blur-md flex items-center ${
          isLocked
            ? 'bg-slate-200/60 border-slate-300 text-slate-500 cursor-not-allowed opacity-80'
            : theme.bg
        }`}
      >
        {/* Dynamic fill behind thumb */}
        {!isLocked && (
          <div
            className={`absolute top-0 bottom-0 left-0 ${theme.track} rounded-full transition-all duration-75`}
            style={{ width: `${Math.max(thumbOffset + 52, 52)}px` }}
          />
        )}

        {/* Center Label Text */}
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none px-14 text-center">
          <span
            className={`text-xs font-bold uppercase tracking-wider transition-opacity duration-150 ${
              isDragging && dragProgress > 0.3 ? 'opacity-20' : 'opacity-90'
            }`}
          >
            {isSuccess ? 'Confirmed!' : isLoading ? 'Validating...' : label}
          </span>
        </div>

        {/* Draggable Thumb */}
        <div
          onMouseDown={handleTouchStart}
          onTouchStart={handleTouchStart}
          style={{
            transform: `translateX(${thumbOffset}px)`,
            transition: isDragging ? 'none' : 'transform 0.25s cubic-bezier(0.2, 0.8, 0.2, 1)',
          }}
          className={`relative z-10 w-12 h-12 rounded-full flex items-center justify-center cursor-grab active:cursor-grabbing transition-shadow ${
            isLocked
              ? 'bg-slate-300 text-slate-500 shadow-none cursor-not-allowed'
              : isSuccess
              ? theme.success
              : theme.thumb
          }`}
        >
          {isLoading ? (
            <Loader2 size={20} className="animate-spin" />
          ) : isSuccess ? (
            <Check size={20} className="stroke-[3]" />
          ) : isLocked ? (
            <Lock size={18} />
          ) : (
            <ChevronRight size={22} className="stroke-[2.5]" />
          )}
        </div>
      </div>

      {/* Locked Reason Note */}
      {isLocked && lockedReason && (
        <div className="mt-1.5 px-3 text-center">
          <p className="text-[11px] text-slate-600 font-medium leading-tight flex items-center justify-center gap-1">
            <Lock size={11} className="inline text-slate-400 shrink-0" />
            <span>{lockedReason}</span>
          </p>
        </div>
      )}
    </div>
  )
}

