import { useState, useRef, useEffect } from 'react'
import { ChevronDown, Search, X, Check } from 'lucide-react'

interface SearchableSelectProps {
  id?: string
  label?: string
  value: string
  onChange: (value: string) => void
  options: string[]
  placeholder?: string
  disabled?: boolean
  disabledPlaceholder?: string
  icon?: React.ReactNode
  required?: boolean
  error?: string
}

export function SearchableSelect({
  id,
  label,
  value,
  onChange,
  options,
  placeholder = 'Select option…',
  disabled = false,
  disabledPlaceholder = 'Select preceding option first',
  icon,
  required = false,
  error,
}: SearchableSelectProps) {
  const [open, setOpen] = useState(false)
  const [search, setSearch] = useState('')
  const containerRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  // Filter options based on search query
  const filteredOptions = options.filter((opt) =>
    opt.toLowerCase().includes(search.toLowerCase())
  )

  // Close dropdown when clicking outside
  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])

  const handleSelect = (opt: string) => {
    onChange(opt)
    setOpen(false)
    setSearch('')
  }

  const handleClear = (e: React.MouseEvent) => {
    e.stopPropagation()
    onChange('')
    setSearch('')
  }

  const cleanLabel = label ? label.replace(/\*+$/, '').trim() : ''

  return (
    <div
      className={`space-y-1 relative w-full ${open ? 'z-[60]' : 'z-auto'}`}
      ref={containerRef}
    >
      {cleanLabel && (
        <label className="text-xs font-semibold text-[#526353] block ml-1">
          {cleanLabel} {required && <span className="text-red-500">*</span>}
        </label>
      )}

      {/* Input / Dropdown Trigger Capsule */}
      <div
        id={id}
        onClick={() => {
          if (!disabled) {
            setOpen(!open)
            if (!open) {
              setTimeout(() => inputRef.current?.focus(), 50)
            }
          }
        }}
        className={`liquid-capsule-input cursor-pointer transition-all w-full ${
          disabled ? 'opacity-55 cursor-not-allowed !bg-white/40' : 'hover:border-white'
        } ${open ? 'ring-2 ring-[#daf83c] border-white' : ''}`}
      >
        <div className="liquid-icon-bubble">
          {icon || <Search size={16} />}
        </div>

        <div className="flex-1 min-w-0 pr-1">
          {value ? (
            <span className="text-xs font-bold text-[#142216] truncate block">
              {value}
            </span>
          ) : (
            <span className="text-xs text-[#6e806f] truncate block">
              {disabled ? disabledPlaceholder : placeholder}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1">
          {value && !disabled && (
            <button
              type="button"
              onClick={handleClear}
              className="p-1 rounded-full text-[#6e806f] hover:text-[#142216] transition-colors"
              aria-label="Clear selection"
            >
              <X size={13} />
            </button>
          )}
          <div className="liquid-icon-bubble !w-6 !h-6 pointer-events-none">
            <ChevronDown
              size={14}
              className={`transition-transform duration-200 ${open ? 'rotate-180' : ''}`}
            />
          </div>
        </div>
      </div>

      {/* Dropdown Popover */}
      {open && !disabled && (
        <div
          className="absolute left-0 right-0 top-full mt-1.5 z-[100] rounded-2xl border border-white/95 shadow-2xl p-2 animate-in fade-in slide-in-from-top-2 duration-150"
          style={{
            background:
              'linear-gradient(135deg, rgba(255, 255, 255, 0.99) 0%, rgba(240, 250, 243, 0.98) 100%)',
            backdropFilter: 'blur(30px)',
            boxShadow: '0 16px 36px -4px rgba(20, 34, 22, 0.22), 0 0 0 1px rgba(255, 255, 255, 0.9)',
          }}
        >
          {/* Search field inside dropdown */}
          <div className="flex items-center gap-2 p-2 rounded-xl bg-white/80 border border-white mb-2 shadow-2xs">
            <Search size={14} className="text-[#6e806f] shrink-0" />
            <input
              ref={inputRef}
              type="text"
              placeholder="Search or type name…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full bg-transparent border-none outline-none text-xs font-semibold text-[#142216] placeholder-[#8ea290]"
              onClick={(e) => e.stopPropagation()}
            />
            {search && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation()
                  setSearch('')
                }}
                className="text-[#6e806f] hover:text-[#142216]"
              >
                <X size={13} />
              </button>
            )}
          </div>

          {/* List of options */}
          <div className="max-h-56 overflow-y-auto space-y-1 pr-0.5 scrollbar-thin">
            {filteredOptions.length === 0 ? (
              <div className="py-4 text-center text-xs text-[#526353]">
                No match found for "{search}"
              </div>
            ) : (
              filteredOptions.map((opt) => {
                const isSelected = opt === value
                return (
                  <button
                    key={opt}
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation()
                      handleSelect(opt)
                    }}
                    className={`w-full text-left px-3 py-2 rounded-xl text-xs font-semibold transition-all flex items-center justify-between cursor-pointer ${
                      isSelected
                        ? 'bg-[#daf83c] text-[#15220f] font-bold shadow-2xs'
                        : 'text-[#142216] hover:bg-white/80'
                    }`}
                  >
                    <span className="truncate">{opt}</span>
                    {isSelected && <Check size={14} className="shrink-0" />}
                  </button>
                )
              })
            )}
          </div>
        </div>
      )}

      {error && <p className="text-[11px] text-red-600 ml-1">{error}</p>}
    </div>
  )
}
