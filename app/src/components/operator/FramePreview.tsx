"use client";

import { useEffect, useRef, useState } from "react";
import type { Slot } from "@/lib/operator-types";

interface Props {
  imageUrl: string;
  width: number;
  height: number;
  slots: Slot[];
  editable?: boolean;
  onChange?: (slots: Slot[]) => void;
  activeIndex?: number | null;
  onActiveChange?: (index: number) => void;
}

type ResizeHandle = "n" | "s" | "e" | "w" | "ne" | "nw" | "se" | "sw";

interface DragState {
  index: number;
  mode: "move" | "resize" | "rotate";
  handle?: ResizeHandle;
  startX: number;
  startY: number;
  origin: Slot;
  angleOffset?: number;
}

const RESIZE_HANDLES: { handle: ResizeHandle; position: string; cursor: string }[] = [
  { handle: "nw", position: "-left-1.5 -top-1.5", cursor: "cursor-nwse-resize" },
  { handle: "n", position: "left-1/2 -top-1.5 -translate-x-1/2", cursor: "cursor-ns-resize" },
  { handle: "ne", position: "-right-1.5 -top-1.5", cursor: "cursor-nesw-resize" },
  { handle: "e", position: "-right-1.5 top-1/2 -translate-y-1/2", cursor: "cursor-ew-resize" },
  { handle: "se", position: "-right-1.5 -bottom-1.5", cursor: "cursor-nwse-resize" },
  { handle: "s", position: "left-1/2 -bottom-1.5 -translate-x-1/2", cursor: "cursor-ns-resize" },
  { handle: "sw", position: "-left-1.5 -bottom-1.5", cursor: "cursor-nesw-resize" },
  { handle: "w", position: "-left-1.5 top-1/2 -translate-y-1/2", cursor: "cursor-ew-resize" },
];

/** Pratinjau overlay + penyesuaian slot di browser operator (§6.3.1). */
export function FramePreview({
  imageUrl,
  width,
  height,
  slots,
  editable,
  onChange,
  activeIndex,
  onActiveChange,
}: Props) {
  const boundsRef = useRef<HTMLDivElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const [bounds, setBounds] = useState({ width: 0, height: 0 });
  const drag = useRef<DragState | null>(null);
  const [internalActive, setInternalActive] = useState<number | null>(null);
  const active = activeIndex === undefined ? internalActive : activeIndex;
  const [rotationBadge, setRotationBadge] = useState<{ x: number; y: number; degrees: number } | null>(null);

  const selectActive = (index: number) => {
    setInternalActive(index);
    onActiveChange?.(index);
  };

  useEffect(() => {
    const el = boundsRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => {
      if (entry) setBounds({ width: entry.contentRect.width, height: entry.contentRect.height });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const scale =
    width > 0 && height > 0
      ? Math.min(bounds.width / width, bounds.height / height)
      : 0;
  const minSide = 20;

  const clamp = (slot: Slot): Slot => {
    const w = Math.round(Math.max(minSide, Math.min(slot.w, width)));
    const h = Math.round(Math.max(minSide, Math.min(slot.h, height)));
    const x = Math.round(Math.max(0, Math.min(slot.x, width - w)));
    const y = Math.round(Math.max(0, Math.min(slot.y, height - h)));
    return { x, y, w, h, rotation: slot.rotation ?? 0 };
  };

  const begin = (
    e: React.PointerEvent,
    index: number,
    mode: DragState["mode"],
    handle?: ResizeHandle
  ) => {
    if (!editable) return;
    e.stopPropagation();
    e.preventDefault();
    const origin = { ...slots[index], rotation: slots[index].rotation ?? 0 };
    const rect = boxRef.current?.getBoundingClientRect();
    const centerX = rect ? rect.left + ((origin.x + origin.w / 2) / width) * rect.width : e.clientX;
    const centerY = rect ? rect.top + ((origin.y + origin.h / 2) / height) * rect.height : e.clientY;
    const pointerAngle = Math.atan2(e.clientY - centerY, e.clientX - centerX) * (180 / Math.PI);
    drag.current = {
      index,
      mode,
      handle,
      startX: e.clientX,
      startY: e.clientY,
      origin,
      angleOffset: (origin.rotation ?? 0) - pointerAngle,
    };
    boxRef.current?.setPointerCapture(e.pointerId);
    selectActive(index);
  };

  const move = (e: React.PointerEvent) => {
    const currentDrag = drag.current;
    const rect = boxRef.current?.getBoundingClientRect();
    if (!currentDrag || !rect || rect.width === 0 || rect.height === 0 || !onChange) return;

    const dx = ((e.clientX - currentDrag.startX) * width) / rect.width;
    const dy = ((e.clientY - currentDrag.startY) * height) / rect.height;
    const { origin, mode, handle, index } = currentDrag;
    let updated = origin;

    if (mode === "move") {
      updated = clamp({ ...origin, x: origin.x + dx, y: origin.y + dy });
    } else if (mode === "resize" && handle) {
      const radians = ((origin.rotation ?? 0) * Math.PI) / 180;
      const localX = dx * Math.cos(radians) + dy * Math.sin(radians);
      const localY = -dx * Math.sin(radians) + dy * Math.cos(radians);
      const west = handle.includes("w");
      const east = handle.includes("e");
      const north = handle.includes("n");
      const south = handle.includes("s");
      const dw = east ? localX : west ? -localX : 0;
      const dh = south ? localY : north ? -localY : 0;
      const w = Math.max(minSide, Math.min(width, origin.w + dw));
      const h = Math.max(minSide, Math.min(height, origin.h + dh));
      const centerLocalX = (east ? 1 : west ? -1 : 0) * (w - origin.w) / 2;
      const centerLocalY = (south ? 1 : north ? -1 : 0) * (h - origin.h) / 2;
      const centerX = centerLocalX * Math.cos(radians) - centerLocalY * Math.sin(radians);
      const centerY = centerLocalX * Math.sin(radians) + centerLocalY * Math.cos(radians);
      updated = clamp({
        ...origin,
        x: origin.x + centerX - (w - origin.w) / 2,
        y: origin.y + centerY - (h - origin.h) / 2,
        w,
        h,
      });
    } else if (mode === "rotate") {
      const centerX = rect.left + ((origin.x + origin.w / 2) / width) * rect.width;
      const centerY = rect.top + ((origin.y + origin.h / 2) / height) * rect.height;
      const pointerAngle = Math.atan2(e.clientY - centerY, e.clientX - centerX) * (180 / Math.PI);
      let degrees = Math.max(-20, Math.min(20, pointerAngle + (currentDrag.angleOffset ?? 0)));
      if (Math.abs(degrees) <= 1.5) degrees = 0;
      degrees = Math.round(degrees * 10) / 10;
      updated = clamp({ ...origin, rotation: degrees });
      setRotationBadge({
        x: e.clientX - rect.left,
        y: e.clientY - rect.top,
        degrees,
      });
    }

    onChange(slots.map((slot, slotIndex) => (slotIndex === index ? updated : slot)));
  };

  const end = () => {
    drag.current = null;
    setRotationBadge(null);
  };

  return (
    <div
      ref={boundsRef}
      className={[
        "flex w-full items-center justify-center",
        editable
          ? "h-[min(48dvh,520px)] min-h-[240px] touch-none sm:min-h-[320px] lg:h-[min(70svh,520px)] lg:min-h-[320px]"
          : "h-[60svh] max-h-[60svh]",
      ].join(" ")}
    >
      <div
        ref={boxRef}
        className="relative shrink-0 select-none touch-none outline outline-4 outline-ink bg-[repeating-conic-gradient(#e5e5e5_0_25%,#ffffff_0_50%)] bg-[length:20px_20px]"
        style={{ aspectRatio: `${width} / ${height}`, width: width * scale, height: height * scale }}
        onPointerMove={move}
        onPointerUp={end}
        onPointerCancel={end}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={imageUrl} alt="Overlay frame" className="absolute inset-0 h-full w-full object-contain" />
        {scale > 0 &&
          slots.map((slot, index) => {
            const rotation = slot.rotation ?? 0;
            const isActive = active === index;
            return (
              <div
                key={index}
                className={[
                  "absolute border-2 bg-brand-red/10",
                  editable ? "cursor-move" : "",
                  isActive ? "z-10 border-brand-cyan bg-brand-cyan/20" : "border-brand-red",
                ].join(" ")}
                style={{
                  left: `${(slot.x / width) * 100}%`,
                  top: `${(slot.y / height) * 100}%`,
                  width: `${(slot.w / width) * 100}%`,
                  height: `${(slot.h / height) * 100}%`,
                  transform: `rotate(${rotation}deg)`,
                  transformOrigin: "center",
                }}
                onPointerDown={(event) => begin(event, index, "move")}
                onClick={() => selectActive(index)}
              >
                <span className="absolute left-0 top-0 bg-brand-red px-1 font-sans text-[11px] font-bold tracking-wide text-white">
                  Slot {index + 1}
                </span>
                {editable && isActive && (
                  <>
                    {RESIZE_HANDLES.map(({ handle, position, cursor }) => (
                      <button
                        key={handle}
                        type="button"
                        aria-label={`Ubah ukuran slot ${index + 1} ${handle}`}
                        className={`absolute ${position} ${cursor} z-20 h-4 w-4 rounded-full border-2 border-ink bg-white shadow-md hover:bg-brand-yellow focus-visible:outline focus-visible:outline-2 focus-visible:outline-ink`}
                        onPointerDown={(event) => begin(event, index, "resize", handle)}
                      />
                    ))}
                    <span className="absolute left-1/2 top-full h-3 -translate-x-1/2 border-l border-ink" />
                    <button
                      type="button"
                      aria-label={`Putar slot ${index + 1}`}
                      className="absolute left-1/2 top-[calc(100%+0.65rem)] z-20 flex h-7 w-7 -translate-x-1/2 items-center justify-center rounded-full border-2 border-ink bg-white font-sans text-base font-semibold leading-none text-ink shadow-md hover:bg-brand-yellow focus-visible:outline focus-visible:outline-2 focus-visible:outline-ink"
                      style={{ transform: `translateX(-50%) rotate(${-rotation}deg)` }}
                      onPointerDown={(event) => begin(event, index, "rotate")}
                    >
                      ↻
                    </button>
                  </>
                )}
              </div>
            );
          })}
        {rotationBadge && (
          <span
            className="pointer-events-none absolute z-30 -translate-x-1/2 -translate-y-full rounded bg-ink px-1.5 py-0.5 font-mono text-xs text-white"
            style={{ left: rotationBadge.x, top: rotationBadge.y - 8 }}
          >
            {rotationBadge.degrees}°
          </span>
        )}
      </div>
    </div>
  );
}
