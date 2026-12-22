import { useEffect, useState } from 'react';
import { TOOL_WATTS, type ToolKind } from '../../shared/optics';

export type PaletteSelection = ToolKind | 'erase';

export type ToolBarProps = {
  allowedTools: readonly ToolKind[];
  selectedTool: PaletteSelection;
  onSelectTool: (tool: PaletteSelection) => void;
  canUndo: boolean;
  canClear: boolean;
  onUndo: () => void;
  onClear: () => void;
};

/**
 * Mobile-ergonomic bottom toolbar: generous tap targets for the 3 optical tools,
 * separated by a visual divider from compact Erase / Undo / two-tap Clear icons.
 */
export const ToolBar = ({
  allowedTools,
  selectedTool,
  onSelectTool,
  canUndo,
  canClear,
  onUndo,
  onClear,
}: ToolBarProps) => {
  const [confirmClear, setConfirmClear] = useState<boolean>(false);

  const isConfirmingClear = canClear && confirmClear;

  useEffect(() => {
    if (!confirmClear) {
      return;
    }
    const id = window.setTimeout(() => {
      setConfirmClear(false);
    }, 2500);
    return () => window.clearTimeout(id);
  }, [confirmClear]);

  const opticalButtons: { id: ToolKind; label: string; cost: string }[] = [];
  if (allowedTools.includes('mirror')) {
    opticalButtons.push({
      id: 'mirror',
      label: 'Mirror',
      cost: `${TOOL_WATTS.mirror}W`,
    });
  }
  if (allowedTools.includes('splitter')) {
    opticalButtons.push({
      id: 'splitter',
      label: 'Splitter',
      cost: `${TOOL_WATTS.splitter}W`,
    });
  }
  if (allowedTools.includes('prism')) {
    opticalButtons.push({
      id: 'prism',
      label: 'Prism',
      cost: `${TOOL_WATTS.prism}W`,
    });
  }

  const handleClearClick = (): void => {
    if (!canClear) {
      return;
    }
    if (!isConfirmingClear) {
      setConfirmClear(true);
      return;
    }
    setConfirmClear(false);
    onClear();
  };

  return (
    <div className="flex w-full max-w-[440px] items-center gap-2">
      {/* Optical Placement Tools */}
      <div className="flex flex-1 items-center gap-1.5">
        {opticalButtons.map((btn) => {
          const active = selectedTool === btn.id;
          return (
            <button
              key={btn.id}
              type="button"
              onClick={() => {
                setConfirmClear(false);
                onSelectTool(btn.id);
              }}
              className={`flex min-h-[44px] flex-1 cursor-pointer flex-col items-center justify-center rounded-lg border px-2 py-1 text-xs font-medium transition-colors ${
                active
                  ? 'border-cyan-400 bg-cyan-500/15 text-cyan-200 shadow-[0_0_12px_rgba(34,211,238,0.16)]'
                  : 'border-slate-700/90 bg-slate-900 text-slate-300 hover:bg-slate-800'
              }`}
            >
              <span>{btn.label}</span>
              <span className="font-mono text-[10px] text-slate-400">
                {btn.cost}
              </span>
            </button>
          );
        })}
      </div>

      {/* Subtle Divider */}
      <div className="h-7 w-px shrink-0 bg-slate-700/75" aria-hidden="true" />

      {/* Compact Utility Icon Buttons (Erase, Undo, Two-Tap Clear) */}
      <div className="flex shrink-0 items-center gap-1">
        <button
          type="button"
          onClick={() => {
            setConfirmClear(false);
            onSelectTool('erase');
          }}
          aria-label="Erase tool"
          title="Erase tool"
          className={`flex h-11 w-10 cursor-pointer items-center justify-center rounded-lg border transition-colors ${
            selectedTool === 'erase'
              ? 'border-rose-400/80 bg-rose-500/15 text-rose-200'
              : 'border-slate-700/90 bg-slate-900 text-slate-300 hover:bg-slate-800'
          }`}
        >
          <svg
            viewBox="0 0 24 24"
            className="h-4 w-4"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="m7 21-4.3-4.3c-1-1-1-2.5 0-3.4l9.6-9.6c1-1 2.5-1 3.4 0l5.6 5.6c1 1 1 2.5 0 3.4L13 21" />
            <path d="M22 21H7" />
            <path d="m5 11 9 9" />
          </svg>
        </button>

        <button
          type="button"
          onClick={() => {
            setConfirmClear(false);
            onUndo();
          }}
          disabled={!canUndo}
          aria-label="Undo"
          title="Undo"
          className="flex h-11 w-10 cursor-pointer items-center justify-center rounded-lg border border-slate-700/90 bg-slate-900 text-slate-300 transition-colors hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-35"
        >
          <svg
            viewBox="0 0 24 24"
            className="h-4 w-4"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M9 14 4 9l5-5" />
            <path d="M4 9h10.5a5.5 5.5 0 0 1 5.5 5.5 5.5 5.5 0 0 1-5.5 5.5H11" />
          </svg>
        </button>

        <button
          type="button"
          onClick={handleClearClick}
          disabled={!canClear}
          aria-label={isConfirmingClear ? 'Tap again to confirm clear' : 'Clear board'}
          title={isConfirmingClear ? 'Tap again to clear' : 'Clear board'}
          className={`flex h-11 cursor-pointer items-center justify-center rounded-lg border px-2.5 transition-all disabled:cursor-not-allowed disabled:opacity-35 ${
            isConfirmingClear
              ? 'border-rose-400 bg-rose-500/20 text-rose-200'
              : 'w-10 border-slate-700/90 bg-slate-900 text-slate-300 hover:bg-slate-800'
          }`}
        >
          {isConfirmingClear ? (
            <span className="font-mono text-[10px] font-semibold whitespace-nowrap">
              Clear?
            </span>
          ) : (
            <svg
              viewBox="0 0 24 24"
              className="h-4 w-4"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M3 6h18" />
              <path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6" />
              <path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2" />
            </svg>
          )}
        </button>
      </div>
    </div>
  );
};
