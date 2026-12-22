import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bot, Calendar, MessageCircle, RotateCcw, Send, Users, X } from 'lucide-react';
import { api, formatDate, formatVnd, resolveAssetUrl } from '../api/client';
import type { ChatbotTourCard, ChatHistoryMessage, ChatResponse } from '../types';

/** Hiển thị **chữ đậm** trong câu trả lời của bot (không dùng dangerouslySetInnerHTML). */
function renderRichText(text: string) {
  return text.split(/(\*\*[^*]+\*\*)/g).map((part, i) =>
    part.startsWith('**') && part.endsWith('**') && part.length > 4
      ? <strong key={i}>{part.slice(2, -2)}</strong>
      : <span key={i}>{part}</span>,
  );
}

interface UiMessage {
  id: string;
  sender: 'USER' | 'BOT';
  text: string;
  intent?: string;
  tours?: ChatbotTourCard[];
  quickReplies?: string[];
}

export function ChatbotWidget() {
  const [open, setOpen] = useState(false);
  const [sessionId, setSessionId] = useState<string>(() => localStorage.getItem('vt_chat_session') || '');
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [messages, setMessages] = useState<UiMessage[]>([
    {
      id: 'welcome',
      sender: 'BOT',
      text: 'Xin chào! Mình là Chatbot tư vấn tour tự động của VietTravel (truy vấn dữ liệu lịch khởi hành, giá và số chỗ trống thật). Bạn muốn đi đâu, ngân sách khoảng bao nhiêu?',
      quickReplies: [
        'Tour Đà Nẵng dưới 5 triệu',
        'Tour Phú Quốc tháng 1 cho 2 người',
        'Tour Sa Pa còn bao nhiêu chỗ?',
        'Xem mã khuyến mãi đang có',
      ],
    },
  ]);

  const bottomRef = useRef<HTMLDivElement>(null);
  const historyLoaded = useRef(false);

  // Lần đầu mở widget: tải lại lịch sử của phiên chat trước đó (nếu có)
  useEffect(() => {
    if (!open || historyLoaded.current || !sessionId) return;
    historyLoaded.current = true;
    api.get<ChatHistoryMessage[]>(`/chatbot/history/${sessionId}`)
      .then((res) => {
        if (res.data.length === 0) return;
        const history: UiMessage[] = res.data.map((m) => ({
          id: `h-${m.id}`,
          sender: m.sender,
          text: m.message,
          intent: m.detectedIntent ?? undefined,
        }));
        setMessages((prev) => [prev[0], ...history, ...prev.slice(1)]);
      })
      .catch(() => {});
  }, [open, sessionId]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, open]);

  const sendMessage = async (textToSend?: string, resetContext = false) => {
    const content = (textToSend ?? input).trim();
    if (!content || sending) return;

    const userMsg: UiMessage = { id: `u-${Date.now()}`, sender: 'USER', text: content };
    setMessages((prev) => [...prev, userMsg]);
    if (!textToSend) setInput('');
    setSending(true);

    try {
      const res = await api.post<ChatResponse>('/chatbot/message', {
        sessionId: sessionId || null,
        message: content,
        resetContext,
      });
      if (res.data.sessionId) {
        setSessionId(res.data.sessionId);
        localStorage.setItem('vt_chat_session', res.data.sessionId);
      }
      setMessages((prev) => [
        ...prev,
        {
          id: `b-${Date.now()}`,
          sender: 'BOT',
          text: res.data.reply,
          intent: res.data.detectedIntent,
          tours: res.data.recommendedTours,
          quickReplies: res.data.quickReplies,
        },
      ]);
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          id: `err-${Date.now()}`,
          sender: 'BOT',
          text: 'Xin lỗi, hiện chưa kết nối được máy chủ tư vấn. Vui lòng kiểm tra Backend API đang chạy.',
        },
      ]);
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="fixed bottom-3 right-3 sm:bottom-5 sm:right-5 z-50">
      {!open ? (
        <button
          onClick={() => setOpen(true)}
          className="group flex items-center gap-2.5 bg-gradient-to-r from-sky-600 to-cyan-600 hover:from-sky-700 hover:to-cyan-700 text-white px-5 py-3.5 rounded-full shadow-xl hover:shadow-2xl transition"
        >
          <MessageCircle className="w-5 h-5" />
          <span className="font-semibold text-sm hidden sm:inline">Chatbot tư vấn tour</span>
        </button>
      ) : (
        <div className="w-[min(410px,calc(100vw-24px))] h-[580px] max-h-[calc(100dvh-90px)] bg-white rounded-2xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden">
          <div className="bg-gradient-to-r from-sky-600 to-cyan-600 text-white px-4 py-3.5 flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-full bg-white/20 flex items-center justify-center">
                <Bot className="w-5 h-5" />
              </div>
              <div>
                <div className="font-bold text-sm">Trợ lý Tư vấn VietTravel</div>
                <div className="text-[11px] text-sky-100">Tra cứu tour, giá &amp; chỗ trống thời gian thực</div>
              </div>
            </div>
            <div className="flex items-center gap-1">
              <button
                onClick={() => sendMessage('Làm mới tìm kiếm', true)}
                title="Làm mới ngữ cảnh tư vấn"
                className="p-1.5 rounded-lg hover:bg-white/20 transition"
              >
                <RotateCcw className="w-4 h-4" />
              </button>
              <button
                onClick={() => setOpen(false)}
                title="Đóng"
                className="p-1.5 rounded-lg hover:bg-white/20 transition"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-slate-50">
            {messages.map((m) => (
              <div key={m.id} className={`flex flex-col ${m.sender === 'USER' ? 'items-end' : 'items-start'}`}>
                <div
                  className={`max-w-[88%] rounded-2xl px-3.5 py-2.5 text-sm whitespace-pre-line leading-relaxed ${
                    m.sender === 'USER'
                      ? 'bg-sky-600 text-white rounded-br-sm'
                      : 'bg-white text-slate-800 border border-slate-200 rounded-bl-sm shadow-sm'
                  }`}
                >
                  {m.sender === 'BOT' ? renderRichText(m.text) : m.text}
                </div>

                {m.tours && m.tours.length > 0 && (
                  <div className="mt-2 w-full space-y-2">
                    {m.tours.map((t) => (
                      <Link
                        key={t.tourId}
                        to={`/tours/${t.slug}`}
                        onClick={() => setOpen(false)}
                        className="flex gap-3 p-2.5 bg-white rounded-xl border border-slate-200 hover:border-sky-400 hover:shadow-md transition"
                      >
                        {t.imageUrl && (
                          <img
                            src={resolveAssetUrl(t.imageUrl)}
                            alt={t.title}
                            className="w-20 h-16 rounded-lg object-cover shrink-0"
                          />
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-bold text-slate-900 line-clamp-2">{t.title}</div>
                          <div className="mt-1 flex items-center gap-2 text-[11px] text-slate-500">
                            <span className="inline-flex items-center gap-0.5">
                              <Calendar className="w-3 h-3 text-sky-600" /> {formatDate(t.nextDepartureDate)}
                            </span>
                            <span className="inline-flex items-center gap-0.5 text-emerald-700 font-medium">
                              <Users className="w-3 h-3" /> Còn {t.availableSeats} chỗ
                            </span>
                          </div>
                          <div className="mt-1 text-xs font-extrabold text-sky-700">{formatVnd(t.price)}</div>
                        </div>
                      </Link>
                    ))}
                  </div>
                )}

                {m.quickReplies && m.quickReplies.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {m.quickReplies.map((qr) => (
                      <button
                        key={qr}
                        onClick={() => sendMessage(qr)}
                        className="text-xs px-2.5 py-1 rounded-full bg-sky-50 text-sky-700 border border-sky-200 hover:bg-sky-100 transition"
                      >
                        {qr}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ))}
            {sending && (
              <div className="text-xs text-slate-400 italic">Chatbot đang truy vấn dữ liệu tour...</div>
            )}
            <div ref={bottomRef} />
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              sendMessage();
            }}
            className="p-3 bg-white border-t border-slate-200 flex items-center gap-2"
          >
            <input
              value={input}
              maxLength={500}
              onChange={(e) => setInput(e.target.value)}
              placeholder="VD: Tour Đà Nẵng dưới 5 triệu cho 2 người..."
              className="flex-1 text-sm px-3.5 py-2 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-sky-500"
            />
            <button
              type="submit"
              disabled={sending || !input.trim()}
              className="p-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 disabled:opacity-50 text-white transition"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
