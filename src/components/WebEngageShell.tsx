import React, { useState } from "react";

/** یک شل UI مثل نمونه‌ی HTML: سه ستون + تاپ‌بار
 *  هر چی به عنوان children بدی، داخل canvas وسط قرار می‌گیره.
 */
export default function WebEngageShell({ children }: { children: React.ReactNode }) {
  const [on, setOn] = useState(false);

  return (
    <div className="app-grid">
      {/* Topbar */}
      <div className="topbar">
        <div className="hstack">
          <button className="btn">← Back</button>
          <div className="title">
            <h1>Lead Follow-Up Email</h1>
            <span className="badge">Journey</span>
            <span className="pill"><span className="small">Last edit</span>&nbsp;2m ago</span>
          </div>
        </div>
        <div className="hstack">
          <div className="toggle">
            <span className="small">{on ? "Active" : "Inactive"}</span>
            <div
              className={`switch ${on ? "on" : ""}`}
              onClick={() => setOn((s) => !s)}
              role="button"
              aria-label="toggle"
            >
              <i />
            </div>
          </div>
          <button className="btn">AI Context ✦</button>
          <button className="btn primary">Publish</button>
        </div>
      </div>

      {/* Leftbar */}
      <div className="leftbar">
        <div className="leftbtn">🏠</div>
        <div className="leftbtn">🧭</div>
        <div className="leftbtn">🧩</div>
        <div className="leftbtn">📊</div>
        <div className="leftbtn">⚙️</div>
      </div>

      {/* Main / Canvas */}
      <div className="main">
        <div className="rf-container">
          <div className="rf-wrapper">
            {/* محتوا: ReactFlow از بیرون تزریق می‌شود */}
            {children}
          </div>
        </div>
      </div>

      {/* Right Sidebar مثل نمونه: تب‌ها و کاتالوگ اکشن‌ها (استاتیک) */}
      <div className="sidebar">
        <div className="tabs">
          <div className="tab">Trigger</div>
          <div className="tab">Condition</div>
          <div className="tab active">Action</div>
        </div>
        <div className="sect">
          <div className="search"><input className="input" placeholder="Search" /></div>

          <div className="short"><div className="sico">⏳</div><div><b>Wait</b><div className="small">Pause the flow</div></div></div>
          <div className="short"><div className="sico">🏷️</div><div><b>Update Tag</b><div className="small">Add or remove tags</div></div></div>
          <div className="short"><div className="sico">✉️</div><div><b>Marketing Email</b><div className="small">Use a template</div></div></div>
          <div className="short"><div className="sico">📮</div><div><b>Sales Email (Your Inbox)</b><div className="small">Send from Gmail</div></div></div>
          <div className="short"><div className="sico">💬</div><div><b>Slack Notification</b><div className="small">Notify a channel</div></div></div>
          <div className="short"><div className="sico">🧪</div><div><b>AB Test</b><div className="small">Split traffic</div></div></div>
          <div className="short"><div className="sico">🔗</div><div><b>Send Webhook</b><div className="small">Call an endpoint</div></div></div>
          <div className="short"><div className="sico">✅</div><div><b>End Workflow</b><div className="small">Stop here</div></div></div>
        </div>
      </div>
    </div>
  );
}
