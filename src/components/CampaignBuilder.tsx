import React, { useEffect, useMemo, useState } from "react";
import toast from "react-hot-toast";
import type {
  OneTimeCampaignPayload,
  CampaignPlanStats,
} from "@pma/contracts";
import {
  listSegments,
  listTemplates,
  previewOneTimeCampaign,
  createOneTimeCampaign,
} from "../lib/api";
import "../styles/campaign-builder.css";

type Segment = { id: string; name: string };
type Template = { id: string; name: string; channel: string; subject?: string };

type WizardStep = {
  key: string;
  title: string;
  description: string;
};

const steps: WizardStep[] = [
  { key: "audience", title: "Audience", description: "Choose segment" },
  { key: "content", title: "Content", description: "Select template" },
  { key: "schedule", title: "Schedule", description: "Define delivery time" },
  { key: "sto", title: "STO & DND", description: "Quiet hours and smart send" },
  { key: "frequency", title: "Frequency Cap", description: "Prevent over-messaging" },
  { key: "control", title: "Control Group", description: "Measure lift" },
  { key: "review", title: "Review", description: "Preview & publish" },
];

type FormState = {
  name: string;
  channel: OneTimeCampaignPayload["channel"];
  segmentId: string;
  templateId: string;
  scheduleType: "now" | "later";
  scheduleAt: string;
  userTimezone: boolean;
  sto: boolean;
  dndEnabled: boolean;
  dndStart: string;
  dndEnd: string;
  frequencyEnabled: boolean;
  frequencyScope: "global" | "channel";
  frequencyDay?: number;
  frequencyWeek?: number;
  frequencyMonth?: number;
  frequencyGap?: number;
  controlEnabled: boolean;
  controlPct: number;
};

const initialForm: FormState = {
  name: "One-time Campaign",
  channel: "EMAIL",
  segmentId: "",
  templateId: "",
  scheduleType: "now",
  scheduleAt: new Date().toISOString().slice(0, 16),
  userTimezone: false,
  sto: false,
  dndEnabled: false,
  dndStart: "21:00",
  dndEnd: "08:00",
  frequencyEnabled: false,
  frequencyScope: "global",
  controlEnabled: false,
  controlPct: 10,
};

function buildPayload(form: FormState): OneTimeCampaignPayload {
  const schedule: OneTimeCampaignPayload["schedule"] = {
    type: form.scheduleType,
    user_timezone: form.userTimezone,
  };

  if (form.scheduleType === "later" && form.scheduleAt) {
    schedule.at = new Date(form.scheduleAt).toISOString();
  }

  const payload: OneTimeCampaignPayload = {
    name: form.name,
    channel: form.channel,
    segment_id: form.segmentId,
    template_id: form.templateId,
    schedule,
    sto: form.sto && form.dndEnabled,
  };

  if (form.dndEnabled) {
    payload.dnd = { start: form.dndStart, end: form.dndEnd };
  }

  if (form.frequencyEnabled) {
    payload.frequency_cap = {
      scope: form.frequencyScope,
      day: form.frequencyDay,
      week: form.frequencyWeek,
      month: form.frequencyMonth,
      gap_minutes: form.frequencyGap,
    };
  }

  if (form.controlEnabled) {
    payload.control_group = {
      enabled: true,
      pct: Math.min(50, Math.max(0, form.controlPct)),
    };
  }

  return payload;
}

function formatPercent(value: number, total: number): string {
  if (!total) return "0%";
  return `${Math.round((value / total) * 100)}%`;
}

export default function CampaignBuilder() {
  const [step, setStep] = useState(0);
  const [form, setForm] = useState<FormState>(initialForm);
  const [segments, setSegments] = useState<Segment[]>([]);
  const [templates, setTemplates] = useState<Template[]>([]);
  const [preview, setPreview] = useState<CampaignPlanStats | null>(null);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        const [segRes, tplRes] = await Promise.all([
          listSegments(),
          listTemplates(),
        ]);
        setSegments(segRes);
        setTemplates(tplRes);
        if (!form.segmentId && segRes.length) {
          setForm((prev) => ({ ...prev, segmentId: segRes[0].id }));
        }
        if (!form.templateId && tplRes.length) {
          setForm((prev) => ({ ...prev, templateId: tplRes[0].id, channel: tplRes[0].channel }));
        }
      } catch (error) {
        console.error(error);
        toast.error("خطا در خواندن سگمنت یا تمپلیت");
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const template = templates.find((t) => t.id === form.templateId);
    if (template && template.channel !== form.channel) {
      setForm((prev) => ({ ...prev, channel: template.channel as FormState["channel"] }));
    }
  }, [form.templateId, templates]);

  const distributions = useMemo(() => {
    if (!preview) return [];
    const total = preview.scheduled;
    return Object.entries(preview.distribution)
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([date, count]) => ({
        date,
        count,
        percent: formatPercent(count, total || 1),
      }));
  }, [preview]);

  const skipBreakdown = useMemo(() => {
    if (!preview) return [];
    return Object.entries(preview.skipReasons)
      .filter(([, value]) => value > 0)
      .map(([reason, count]) => ({ reason, count }));
  }, [preview]);

  const updateForm = <K extends keyof FormState>(key: K, value: FormState[K]) => {
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  const handlePreview = async () => {
    try {
      setLoadingPreview(true);
      const payload = buildPayload(form);
      const stats = await previewOneTimeCampaign(payload);
      setPreview(stats);
      toast.success("پیش‌نمایش آماده شد");
    } catch (error: any) {
      console.error(error);
      toast.error(error?.message || "پیش‌نمایش ناموفق بود");
    } finally {
      setLoadingPreview(false);
    }
  };

  const handleSubmit = async () => {
    if (!form.segmentId || !form.templateId) {
      toast.error("سگمنت و تمپلیت را مشخص کنید");
      return;
    }
    try {
      setSubmitting(true);
      const payload = buildPayload(form);
      const res = await createOneTimeCampaign(payload);
      setPreview(res.stats);
      toast.success("کمپین ایجاد شد");
    } catch (error: any) {
      console.error(error);
      toast.error(error?.message || "ایجاد کمپین ناموفق بود");
    } finally {
      setSubmitting(false);
    }
  };

  const canNext = step < steps.length - 1;
  const canPrev = step > 0;

  const currentStep = steps[step];

  return (
    <div className="campaign-builder">
      <aside className="campaign-steps">
        <h2>One-time Campaign</h2>
        <ol>
          {steps.map((s, index) => (
            <li key={s.key} className={index === step ? "active" : ""}>
              <button type="button" onClick={() => setStep(index)}>
                <span className="step-index">{index + 1}</span>
                <div>
                  <div className="step-title">{s.title}</div>
                  <div className="step-desc">{s.description}</div>
                </div>
              </button>
            </li>
          ))}
        </ol>
        <div className="step-actions">
          <button type="button" onClick={() => canPrev && setStep(step - 1)} disabled={!canPrev}>
            قبلی
          </button>
          <button type="button" onClick={() => canNext && setStep(step + 1)} disabled={!canNext}>
            بعدی
          </button>
        </div>
      </aside>

      <section className="campaign-form">
        {currentStep.key === "audience" && (
          <div className="card">
            <h3>سگمنت هدف</h3>
            <label className="field">
              <span>نام کمپین</span>
              <input
                type="text"
                value={form.name}
                onChange={(e) => updateForm("name", e.target.value)}
              />
            </label>
            <label className="field">
              <span>سگمنت</span>
              <select
                value={form.segmentId}
                onChange={(e) => updateForm("segmentId", e.target.value)}
              >
                <option value="">انتخاب کنید</option>
                {segments.map((segment) => (
                  <option key={segment.id} value={segment.id}>
                    {segment.name}
                  </option>
                ))}
              </select>
            </label>
          </div>
        )}

        {currentStep.key === "content" && (
          <div className="card">
            <h3>محتوا و کانال</h3>
            <label className="field">
              <span>کانال</span>
              <select
                value={form.channel}
                onChange={(e) => updateForm("channel", e.target.value as FormState["channel"])}
              >
                {[
                  "EMAIL",
                  "SMS",
                  "PUSH",
                  "WEB_PUSH",
                  "WHATSAPP",
                ].map((ch) => (
                  <option key={ch} value={ch}>
                    {ch}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>تمپلیت</span>
              <select
                value={form.templateId}
                onChange={(e) => updateForm("templateId", e.target.value)}
              >
                <option value="">انتخاب کنید</option>
                {templates
                  .filter((tpl) => tpl.channel === form.channel)
                  .map((tpl) => (
                    <option key={tpl.id} value={tpl.id}>
                      {tpl.name}
                    </option>
                  ))}
              </select>
            </label>
          </div>
        )}

        {currentStep.key === "schedule" && (
          <div className="card">
            <h3>زمان‌بندی</h3>
            <label className="field">
              <span>نوع ارسال</span>
              <select
                value={form.scheduleType}
                onChange={(e) => updateForm("scheduleType", e.target.value as FormState["scheduleType"])}
              >
                <option value="now">ارسال فوری</option>
                <option value="later">ارسال در زمان مشخص</option>
              </select>
            </label>
            {form.scheduleType === "later" && (
              <label className="field">
                <span>تاریخ و ساعت</span>
                <input
                  type="datetime-local"
                  value={form.scheduleAt}
                  onChange={(e) => updateForm("scheduleAt", e.target.value)}
                />
              </label>
            )}
            <label className="checkbox">
              <input
                type="checkbox"
                checked={form.userTimezone}
                onChange={(e) => updateForm("userTimezone", e.target.checked)}
              />
              <span>ارسال براساس تایم‌زون کاربر</span>
            </label>
          </div>
        )}

        {currentStep.key === "sto" && (
          <div className="card">
            <h3>STO و زمان‌های مزاحم نشدن</h3>
            <label className="checkbox">
              <input
                type="checkbox"
                checked={form.dndEnabled}
                onChange={(e) => updateForm("dndEnabled", e.target.checked)}
              />
              <span>فعال کردن DND</span>
            </label>
            {form.dndEnabled && (
              <div className="grid-2">
                <label className="field">
                  <span>شروع</span>
                  <input
                    type="time"
                    value={form.dndStart}
                    onChange={(e) => updateForm("dndStart", e.target.value)}
                  />
                </label>
                <label className="field">
                  <span>پایان</span>
                  <input
                    type="time"
                    value={form.dndEnd}
                    onChange={(e) => updateForm("dndEnd", e.target.value)}
                  />
                </label>
              </div>
            )}
            <label className="checkbox disabled-if" data-disabled={!form.dndEnabled}>
              <input
                type="checkbox"
                checked={form.sto}
                disabled={!form.dndEnabled}
                onChange={(e) => updateForm("sto", e.target.checked)}
              />
              <span>فعال کردن Send Time Optimization</span>
            </label>
          </div>
        )}

        {currentStep.key === "frequency" && (
          <div className="card">
            <h3>Frequency Cap</h3>
            <label className="checkbox">
              <input
                type="checkbox"
                checked={form.frequencyEnabled}
                onChange={(e) => updateForm("frequencyEnabled", e.target.checked)}
              />
              <span>فعال کردن محدودیت ارسال</span>
            </label>
            {form.frequencyEnabled && (
              <>
                <label className="field">
                  <span>سطح محدودیت</span>
                  <select
                    value={form.frequencyScope}
                    onChange={(e) => updateForm("frequencyScope", e.target.value as FormState["frequencyScope"])}
                  >
                    <option value="global">سراسری</option>
                    <option value="channel">بر اساس کانال</option>
                  </select>
                </label>
                <div className="grid-2">
                  <label className="field">
                    <span>روزانه</span>
                    <input
                      type="number"
                      min={0}
                      value={form.frequencyDay ?? ""}
                      onChange={(e) => updateForm("frequencyDay", e.target.value ? Number(e.target.value) : undefined)}
                    />
                  </label>
                  <label className="field">
                    <span>هفتگی</span>
                    <input
                      type="number"
                      min={0}
                      value={form.frequencyWeek ?? ""}
                      onChange={(e) => updateForm("frequencyWeek", e.target.value ? Number(e.target.value) : undefined)}
                    />
                  </label>
                  <label className="field">
                    <span>ماهانه</span>
                    <input
                      type="number"
                      min={0}
                      value={form.frequencyMonth ?? ""}
                      onChange={(e) => updateForm("frequencyMonth", e.target.value ? Number(e.target.value) : undefined)}
                    />
                  </label>
                  <label className="field">
                    <span>حداقل فاصله (دقیقه)</span>
                    <input
                      type="number"
                      min={0}
                      value={form.frequencyGap ?? ""}
                      onChange={(e) => updateForm("frequencyGap", e.target.value ? Number(e.target.value) : undefined)}
                    />
                  </label>
                </div>
              </>
            )}
          </div>
        )}

        {currentStep.key === "control" && (
          <div className="card">
            <h3>گروه کنترل</h3>
            <label className="checkbox">
              <input
                type="checkbox"
                checked={form.controlEnabled}
                onChange={(e) => updateForm("controlEnabled", e.target.checked)}
              />
              <span>فعال کردن گروه کنترل</span>
            </label>
            {form.controlEnabled && (
              <label className="field">
                <span>درصد گروه کنترل</span>
                <input
                  type="number"
                  min={0}
                  max={50}
                  value={form.controlPct}
                  onChange={(e) => updateForm("controlPct", Number(e.target.value))}
                />
              </label>
            )}
          </div>
        )}

        {currentStep.key === "review" && (
          <div className="card">
            <h3>مرور و پیش‌نمایش</h3>
            <div className="review-grid">
              <div>
                <strong>سگمنت:</strong> {segments.find((s) => s.id === form.segmentId)?.name || "-"}
              </div>
              <div>
                <strong>کانال:</strong> {form.channel}
              </div>
              <div>
                <strong>تمپلیت:</strong> {templates.find((t) => t.id === form.templateId)?.name || "-"}
              </div>
              <div>
                <strong>ارسال:</strong> {form.scheduleType === "now" ? "فوری" : new Date(form.scheduleAt).toLocaleString()}
              </div>
              <div>
                <strong>STO:</strong> {form.sto && form.dndEnabled ? "فعال" : "غیرفعال"}
              </div>
              <div>
                <strong>Control:</strong> {form.controlEnabled ? `${form.controlPct}%` : "غیرفعال"}
              </div>
            </div>

            <div className="review-actions">
              <button type="button" onClick={handlePreview} disabled={loadingPreview}>
                {loadingPreview ? "در حال محاسبه..." : "پیش‌نمایش"}
              </button>
              <button type="button" className="primary" onClick={handleSubmit} disabled={submitting}>
                {submitting ? "در حال ذخیره..." : "ایجاد کمپین"}
              </button>
            </div>

            {preview && (
              <div className="preview-panel">
                <h4>خلاصه ارسال</h4>
                <div className="preview-metrics">
                  <div>
                    <span className="metric-label">کل مخاطبان</span>
                    <span className="metric-value">{preview.audience}</span>
                  </div>
                  <div>
                    <span className="metric-label">ارسال برنامه‌ریزی شده</span>
                    <span className="metric-value">{preview.scheduled}</span>
                  </div>
                  <div>
                    <span className="metric-label">Skip</span>
                    <span className="metric-value">{preview.skipped}</span>
                  </div>
                </div>

                <h5>تقسیم‌بندی زمانی</h5>
                <ul className="distribution">
                  {distributions.map((item) => (
                    <li key={item.date}>
                      <span>{new Date(item.date).toLocaleDateString()}</span>
                      <span>{item.count} نفر ({item.percent})</span>
                    </li>
                  ))}
                  {distributions.length === 0 && <li>داده‌ای برای نمایش نیست</li>}
                </ul>

                {skipBreakdown.length > 0 && (
                  <>
                    <h5>دلایل Skip</h5>
                    <ul className="distribution">
                      {skipBreakdown.map((item) => (
                        <li key={item.reason}>
                          <span>{item.reason}</span>
                          <span>{item.count}</span>
                        </li>
                      ))}
                    </ul>
                  </>
                )}
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
