"use client";

import React from "react";
import { useRouter } from "next/navigation";
import { filterOmniFeatures, type OmniFeatureItem } from "@/lib/features";

interface SlashCommandMenuProps {
  query: string;
  activeIndex: number;
  placement?: "above" | "below";
  onSelect?: (item: OmniFeatureItem) => void;
  onClose?: () => void;
}

export function SlashCommandMenu({
  query,
  activeIndex,
  placement = "below",
  onSelect,
  onClose,
}: SlashCommandMenuProps) {
  const router = useRouter();
  const items = filterOmniFeatures(query);

  const handleChoose = (item: OmniFeatureItem) => {
    if (onSelect) {
      onSelect(item);
    } else {
      router.push(item.href);
    }
    onClose?.();
  };

  return (
    <div
      role="listbox"
      aria-label="OmniAI features"
      className={`slash-menu scroller ${placement === "above" ? "is-above" : "is-below"}`}
    >
      <div className="slash-menu-header">
        <span>OMNIAI FEATURES</span>
        <span>{items.length} matches • ↑↓ Enter</span>
      </div>

      {items.length === 0 ? (
        <div style={{ padding: "0.75rem", fontSize: "0.85rem", color: "var(--text-muted)" }}>
          No matching features for &ldquo;{query}&rdquo;.
        </div>
      ) : (
        <ul className="slash-menu-list">
          {items.map((item, idx) => {
            const Icon = item.icon;
            const isActive = idx === activeIndex;
            return (
              <li key={item.id} role="option" aria-selected={isActive}>
                <button
                  type="button"
                  className={`slash-menu-item ${isActive ? "is-active" : ""}`}
                  onMouseDown={(e) => {
                    // Prevent input blur before selection runs
                    e.preventDefault();
                    handleChoose(item);
                  }}
                >
                  <span style={{ display: "inline-flex", alignItems: "center", gap: "0.55rem", minWidth: 0 }}>
                    <Icon size={15} aria-hidden="true" />
                    <span style={{ fontWeight: 600 }}>{item.label}</span>
                    <span style={{ fontSize: "0.74rem", color: "var(--text-muted)" }}>{item.category}</span>
                  </span>
                  <span className="pill">{item.badge}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
