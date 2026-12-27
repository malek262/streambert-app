import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { CloseIcon } from "./Icons";
import { focusDialogControl } from "../utils/gamepadSpatialNav";
import { isTv } from "../platform/capabilities";

/**
 * Shown when a title-resolved provider returns several plausible titles for
 * the same query. The app never guesses: the user picks the right one and the
 * resolver continues from that item.
 */
export default function ArabicSourcePicker({
  candidates,
  sourceLabel,
  onPick,
  onClose,
}) {
  const { t } = useTranslation();
  const firstItem = useRef(null);
  const heading = t("sources.picker.title", { source: sourceLabel });
  useEffect(() => focusDialogControl(firstItem.current, isTv), []);

  useEffect(() => {
    const handler = (e) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopPropagation();
      onClose();
    };
    window.addEventListener("keydown", handler, true);
    return () => window.removeEventListener("keydown", handler, true);
  }, [onClose]);

  return (
    <div className="blocked-modal-overlay arabic-servers-overlay" onClick={onClose}>
      <div className="arabic-picker" role="dialog" aria-modal="true" aria-label={heading} onClick={(e) => e.stopPropagation()}>
        <div className="blocked-modal-header">
          <div className="blocked-modal-title">
            {heading}
          </div>
          <button
            className="blocked-modal-close"
            data-gamepad-close
            onClick={onClose}
            title={t("common.close")}
          >
            <CloseIcon />
          </button>
        </div>

        <div className="arabic-picker__hint">{t("sources.picker.hint")}</div>

        <div className="arabic-picker__list">
          {candidates.map((candidate, index) => (
            <button
              key={candidate.url || candidate.id || index}
              ref={index === 0 ? firstItem : null}
              className="arabic-picker__item"
              onClick={() => onPick(candidate)}
            >
              {candidate.image ? (
                <img
                  className="arabic-picker__poster"
                  src={candidate.image}
                  alt=""
                  loading="lazy"
                />
              ) : null}
              <div className="arabic-picker__meta">
                <span className="arabic-picker__title" dir="auto">{candidate.title}</span>
                <span className="arabic-picker__sub">
                  {[
                    candidate.year,
                    candidate.type === "tv"
                      ? t("common.series")
                      : candidate.type === "movie"
                        ? t("common.movie")
                        : null,
                    candidate.season != null
                      ? t("sources.picker.season", { number: candidate.season })
                      : null,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
              </div>
            </button>
          ))}
        </div>

        <div className="blocked-modal-footer">
          <button className="btn btn-ghost" onClick={onClose}>
            {t("sources.picker.cancel")}
          </button>
        </div>
      </div>
    </div>
  );
}
