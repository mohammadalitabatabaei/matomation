// src/components/NodeInspector.tsx
import React from "react";

type JourneyStatus = "DRAFT" | "SCHEDULED" | "RUNNING" | "STOPPED";

type SegmentDTO = {
  id: string;
  name: string;
  rules?: any;
};

type TemplateDTO = {
  id: string;
  channel: "sms" | "email";
  name: string;
  text?: string | null;
  subject?: string | null;
  html?: string | null;
};

type TriggerData =
  | { kind: "segment"; segmentId: string; label?: string }
  | { kind: "event"; event: string; label?: string };

type ActionData =
  | { kind: "sms"; templateId?: string; label?: string }
  | { kind: "email"; templateId?: string; label?: string };

type DelayData = { hours: number; label?: string };
type ConditionData = { label?: string; expression?: string };

type NodeData = TriggerData | ActionData | DelayData | ConditionData;

type Props = {
  node:
    | {
        id: string;
        type?: "trigger" | "action" | "delay" | "condition";
        data?: any;
      }
    | undefined;
  templates: TemplateDTO[];
  segments: SegmentDTO[];
  status: JourneyStatus;
  onChange: (updater: (data: any) => any) => void;
};

const Field: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
  <label className="block text-xs text-gray-600 mb-2">
    <div className="mb-1">{label}</div>
    {children}
  </label>
);

const Note: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div className="text-xs text-gray-500">{children}</div>
);

const NodeInspector: React.FC<Props> = ({ node, templates, segments, status, onChange }) => {
  if (!node) {
    return <div className="text-xs text-gray-500">هیچ نودی انتخاب نشده است.</div>;
  }

  const disabled = status === "RUNNING";

  if (node.type === "trigger") {
    const data = node.data as TriggerData;
    return (
      <div className="space-y-3">
        <div className="font-semibold text-sm">Trigger</div>

        <Field label="نوع تریگر">
          <select
            className="w-full rounded border px-2 py-1 text-sm"
            value={data?.kind ?? "segment"}
            disabled={disabled}
            onChange={(e) =>
              onChange((prev) => {
                const next = { ...prev };
                const kind = e.target.value as "segment" | "event";
                if (kind === "segment") {
                  next.kind = "segment";
                  next.event = undefined;
                } else {
                  next.kind = "event";
                  next.segmentId = undefined;
                }
                return next;
              })
            }
          >
            <option value="segment">Segment</option>
            <option value="event">Event</option>
          </select>
        </Field>

        {data?.kind === "segment" ? (
          <Field label="سگمنت">
            <select
              className="w-full rounded border px-2 py-1 text-sm"
              value={data?.segmentId ?? ""}
              disabled={disabled}
              onChange={(e) =>
                onChange((prev) => {
                  const next = { ...prev, segmentId: e.target.value };
                  const seg = segments.find((s) => s.id === e.target.value);
                  if (seg) next.label = seg.name;
                  return next;
                })
              }
            >
              <option value="" disabled>
                یکی را انتخاب کنید…
              </option>
              {segments.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </Field>
        ) : (
          <Field label="نام رویداد">
            <input
              className="w-full rounded border px-2 py-1 text-sm"
              placeholder="event.checkout.completed"
              value={(data as any)?.event ?? ""}
              disabled={disabled}
              onChange={(e) =>
                onChange((prev) => {
                  const next = { ...prev, event: e.target.value };
                  next.label = e.target.value;
                  return next;
                })
              }
            />
          </Field>
        )}

        <Field label="لیبل اختیاری">
          <input
            className="w-full rounded border px-2 py-1 text-sm"
            placeholder="Trigger label…"
            value={data?.label ?? ""}
            disabled={disabled}
            onChange={(e) => onChange((prev) => ({ ...prev, label: e.target.value }))}
          />
        </Field>

        {disabled && <Note>در حالت RUNNING تغییرات قفل هستند.</Note>}
      </div>
    );
  }

  if (node.type === "action") {
    const data = node.data as ActionData;
    const channel = data?.kind ?? "sms";
    const list = templates.filter((t) => t.channel === channel);

    return (
      <div className="space-y-3">
        <div className="font-semibold text-sm">Action</div>

        <Field label="کانال">
          <select
            className="w-full rounded border px-2 py-1 text-sm"
            value={channel}
            disabled={disabled}
            onChange={(e) =>
              onChange((prev) => {
                const kind = e.target.value as "sms" | "email";
                const next = { ...prev, kind } as any;
                next.templateId = undefined;
                next.label = kind === "sms" ? "Action: SMS" : "Action: Email";
                return next;
              })
            }
          >
            <option value="sms">SMS</option>
            <option value="email">Email</option>
          </select>
        </Field>

        <Field label="قالب">
          <select
            className="w-full rounded border px-2 py-1 text-sm"
            value={data?.templateId ?? ""}
            disabled={disabled}
            onChange={(e) =>
              onChange((prev) => {
                const next = { ...prev, templateId: e.target.value };
                const tpl = templates.find((t) => t.id === e.target.value);
                if (tpl) next.label = `${tpl.channel.toUpperCase()}: ${tpl.name}`;
                return next;
              })
            }
          >
            <option value="" disabled>
              یکی را انتخاب کنید…
            </option>
            {list.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </Field>

        <Field label="لیبل اختیاری">
          <input
            className="w-full rounded border px-2 py-1 text-sm"
            placeholder="Action label…"
            value={(data as any)?.label ?? ""}
            disabled={disabled}
            onChange={(e) => onChange((prev) => ({ ...prev, label: e.target.value }))}
          />
        </Field>

        {disabled && <Note>در حالت RUNNING تغییرات قفل هستند.</Note>}
      </div>
    );
  }

  if (node.type === "delay") {
    const data = node.data as DelayData;
    return (
      <div className="space-y-3">
        <div className="font-semibold text-sm">Delay</div>
        <Field label="ساعت">
          <input
            type="number"
            min={0}
            step={1}
            className="w-full rounded border px-2 py-1 text-sm"
            value={data?.hours ?? 0}
            disabled={disabled}
            onChange={(e) =>
              onChange((prev) => {
                const hours = Math.max(0, Number(e.target.value) || 0);
                return { ...prev, hours, label: `${hours} ساعت Delay` };
              })
            }
          />
        </Field>
        <Field label="لیبل اختیاری">
          <input
            className="w-full rounded border px-2 py-1 text-sm"
            value={data?.label ?? ""}
            disabled={disabled}
            onChange={(e) => onChange((prev) => ({ ...prev, label: e.target.value }))}
          />
        </Field>
        {disabled && <Note>در حالت RUNNING تغییرات قفل هستند.</Note>}
      </div>
    );
  }

  if (node.type === "condition") {
    const data = node.data as ConditionData;
    return (
      <div className="space-y-3">
        <div className="font-semibold text-sm">Condition</div>
        <Field label="لیبل">
          <input
            className="w-full rounded border px-2 py-1 text-sm"
            value={data?.label ?? ""}
            disabled={disabled}
            onChange={(e) => onChange((prev) => ({ ...prev, label: e.target.value }))}
          />
        </Field>
        <Field label="عبارت (اختیاری)">
          <input
            className="w-full rounded border px-2 py-1 text-sm"
            placeholder="totalSpent > 500"
            value={data?.expression ?? ""}
            disabled={disabled}
            onChange={(e) => onChange((prev) => ({ ...prev, expression: e.target.value }))}
          />
        </Field>
        {disabled && <Note>در حالت RUNNING تغییرات قفل هستند.</Note>}
      </div>
    );
  }

  return <div className="text-xs text-gray-500">نوع نود ناشناخته است.</div>;
};

export default NodeInspector;
