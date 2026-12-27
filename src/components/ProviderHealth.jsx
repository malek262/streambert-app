import { useTranslation } from "react-i18next";
import "./ProviderHealth.css";

export default function ProviderHealth({ status, monitor }) {
  const { t, i18n } = useTranslation();
  const date = value => value ? new Date(value).toLocaleString(i18n.language, { dateStyle: "medium", timeStyle: "short" }) : "—";
  const stale = monitor && (Date.now() - monitor.checkedAt > 12 * 3600000 || monitor.version !== status.version);
  const label = monitor?.complete ? "complete" : stale ? "stale" : monitor ? "observing" : "unknown";
  return (
    <section className="source-health" aria-label={t("health.title")}>
      <div>{t(status.source === "remote" ? "health.remote" : "health.bundled")} {status.version}
        {" · "}{t("health.published", { date: date(status.updatedAt) })}</div>
      <div>{t("health.checked", { date: date(status.lastCheckedAt) })}</div>
      <p>{t(`health.${label}`)} {monitor && t("health.observed", { date: date(monitor.checkedAt) })}</p>
      <ul>
        {status.providers.map(({ id, name, enabled, seeds }) => {
          const local = status.observations?.[id];
          const current = local && (!monitor || local.checkedAt >= monitor.checkedAt);
          const state = !enabled ? "off" : current ? local.state : monitor?.providers[id] || "unchecked";
          return (
            <li key={id}>
              <div><strong>{name}</strong><span data-state={state}>{t(`health.${state}`)}</span></div>
              <small>{seeds[0].replace(/^https:\/\//, "")}{seeds.length > 1 ? ` +${seeds.length - 1}` : ""}</small>
              {enabled && current && <small>{t("health.local", { date: date(local.checkedAt) })}</small>}
            </li>
          );
        })}
      </ul>
      <small>{t("health.scope")}</small>
    </section>
  );
}
