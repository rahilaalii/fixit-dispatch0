import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import api, { msg } from "../api";
import { UrgencyBadge, catIcon } from "./ui";

// Our own AI chat bubble. It works on the live website and does not need Chatwoot.
export default function ChatWidget() {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [suggestion, setSuggestion] = useState(null);
  const [handoff, setHandoff] = useState(false);
  const [messages, setMessages] = useState([
    { role: "assistant", text: "Assalam o Alaikum! Tell me what is broken (English or Roman Urdu) and I will suggest the right service." },
  ]);
  const bottom = useRef(null);

  // Always scroll to the newest message
  useEffect(() => { bottom.current?.scrollIntoView({ behavior: "smooth" }); }, [messages, open, busy]);

  async function send(e) {
    e.preventDefault();
    const t = text.trim();
    if (!t || busy) return;
    const next = [...messages, { role: "user", text: t }];
    setMessages(next);
    setText("");
    setError("");
    setBusy(true);
    try {
      const res = await api.post("/chat", { messages: next });
      setMessages([...next, { role: "assistant", text: res.data.reply }]);
      setSuggestion(res.data.suggestion?.category ? res.data.suggestion : null);
      setHandoff(!!res.data.handoff);
    } catch (err) {
      setError(msg(err));
    } finally {
      setBusy(false);
    }
  }

  const bookLink = suggestion
    ? `/customer/new?category=${suggestion.category._id}&description=${encodeURIComponent(suggestion.description || "")}`
    : "/customer/new";

  return (
    <>
      {open && (
        <div className="fixed bottom-24 right-4 z-50 w-[calc(100vw-2rem)] sm:w-96 h-[32rem] max-h-[75vh] bg-white rounded-2xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden">
          <div className="bg-blue-700 text-white px-4 py-3 flex justify-between items-center">
            <div>
              <p className="font-semibold">FixIt Assistant</p>
              <p className="text-xs text-blue-100">Describe the problem, get the right service</p>
            </div>
            <button onClick={() => setOpen(false)} className="text-blue-100 hover:text-white text-xl leading-none" aria-label="Close chat">x</button>
          </div>

          <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-slate-50">
            {messages.map((m, i) => (
              <div key={i} className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}>
                <div className={`max-w-[85%] rounded-2xl px-3.5 py-2 text-sm ${m.role === "user" ? "bg-blue-700 text-white" : "bg-white border border-slate-200 text-slate-800"}`}>
                  {m.text}
                </div>
              </div>
            ))}
            {busy && <p className="text-xs text-slate-400">Typing...</p>}
            {error && <p className="text-xs text-red-600">{error}</p>}

            {suggestion && !busy && (
              <div className="bg-white border border-blue-200 rounded-2xl p-3">
                <p className="text-sm font-semibold">{catIcon(suggestion.category.name)} {suggestion.category.name}</p>
                <div className="mt-1"><UrgencyBadge urgency={suggestion.urgency} /></div>
                <div className="flex gap-2 mt-3">
                  <Link to={bookLink} onClick={() => setOpen(false)}
                    className="bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg px-3 py-1.5 text-sm font-medium">Book now</Link>
                  <Link to={`/providers?category=${suggestion.category._id}`} onClick={() => setOpen(false)}
                    className="bg-white border border-slate-300 text-slate-700 rounded-lg px-3 py-1.5 text-sm font-medium">See technicians</Link>
                </div>
              </div>
            )}
            {handoff && (
              <p className="text-xs text-slate-500">I may not be able to answer this fully. Book a service and mention it in the description, and our admin will help.</p>
            )}
            <div ref={bottom} />
          </div>

          <form onSubmit={send} className="p-3 border-t border-slate-200 flex gap-2 bg-white">
            <input value={text} onChange={(e) => setText(e.target.value)} maxLength={500}
              placeholder="Example: tap leak ho raha hai"
              className="flex-1 border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" />
            <button type="submit" disabled={busy || !text.trim()}
              className="bg-blue-700 hover:bg-blue-800 text-white rounded-lg px-4 text-sm font-medium disabled:opacity-50">Send</button>
          </form>
        </div>
      )}

      <button onClick={() => setOpen(!open)} aria-label="Open chat assistant"
        className="fixed bottom-5 right-4 z-50 w-14 h-14 rounded-full bg-blue-700 hover:bg-blue-800 text-white text-2xl shadow-xl flex items-center justify-center">
        {open ? "x" : "\u{1F4AC}"}
      </button>
    </>
  );
}
