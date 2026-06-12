'use client';

import { useState, useEffect, useRef, FormEvent, useCallback } from 'react';
import Toast from '@/components/Toast';

interface Message {
  id: string;
  text: string;
  sender: 'user' | 'bot';
  createdAt: string;
}

interface ChatData {
  id: string;
  title: string;
  characterName: string;
  scenario: string;
  language: 'ID' | 'EN';
  pendingGeneration: boolean;
  sceneImageUrl?: string | null;
}

interface Props {
  chatId: string;
}

type MessageBlock = {
  type: 'narrator' | 'character' | 'start' | 'end';
  name?: string;
  content: string[];
};

async function readError(res: Response, fallback: string) {
  try {
    const data = await res.json();
    return data.error || fallback;
  } catch {
    return fallback;
  }
}

function wait(ms: number) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

export default function ChatInterface({ chatId }: Props) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [chatData, setChatData] = useState<ChatData | null>(null);

  const [actionInput, setActionInput] = useState('');
  const [dialogueInput, setDialogueInput] = useState('');

  const [isLoading, setIsLoading] = useState(false);
  const [streamingContent, setStreamingContent] = useState('');
  const [error, setError] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const hasTriggeredGeneration = useRef(false);
  const shouldScrollRef = useRef(false);

  const [showLoadingOverlay, setShowLoadingOverlay] = useState(false);
  const [loadingProgress, setLoadingProgress] = useState(0);
  const [loadingStage, setLoadingStage] = useState<'generating' | 'painting'>('generating');
  const [fadingOut, setFadingOut] = useState(false);

  const [editingMessageId, setEditingMessageId] = useState<string | null>(null);
  const [editText, setEditText] = useState('');

  const formatTextContent = (content: string, isNarrator: boolean = false) => {
    const parts = content.split(/(\*[^*]+\*)/g);

    return parts.map((part, index) => {
      if (part.startsWith('*') && part.endsWith('*')) {
        if (isNarrator) {
          return <strong key={index} className="font-semibold text-white">{part.slice(1, -1)}</strong>;
        }

        return <em key={index} className="text-gray-400">{part.slice(1, -1)}</em>;
      }

      if (!part.trim()) return null;
      return <span key={index}>{part}</span>;
    });
  };

  const parseMessageBlocks = (fullText: string) => {
    const lines = fullText.split('\n');
    const blocks: MessageBlock[] = [];
    let currentBlock: MessageBlock | null = null;

    const startNewBlock = (type: MessageBlock['type'], name?: string) => {
      if (currentBlock) blocks.push(currentBlock);
      currentBlock = { type, name, content: [] };
    };

    lines.forEach(line => {
      const trimmed = line.trim();

      if (trimmed.includes('<START_OF_STORY>')) {
        startNewBlock('start');
        return;
      }

      if (trimmed.includes('<END_OF_STORY>')) {
        startNewBlock('end');
        return;
      }

      if (trimmed.match(/^<\|(narator|narrator)\|>$/i)) {
        startNewBlock('narrator');
        return;
      }

      const charMatch = trimmed.match(/^<\|(.+?)\|>$/);
      if (charMatch) {
        startNewBlock('character', charMatch[1]);
        return;
      }

      if (currentBlock) {
        currentBlock.content.push(line);
      } else if (trimmed) {
        currentBlock = { type: 'narrator', content: [line] };
      }
    });

    if (currentBlock) blocks.push(currentBlock);
    return blocks;
  };

  const loadChat = useCallback(async () => {
    const res = await fetch(`/api/chats/${chatId}`, { cache: 'no-store' });
    if (!res.ok) throw new Error(await readError(res, 'Failed to load adventure.'));

    const data = await res.json();
    setChatData(data.chat);
    return data.chat as ChatData;
  }, [chatId]);

  const loadMessages = useCallback(async () => {
    const res = await fetch(`/api/chats/${chatId}/messages`, { cache: 'no-store' });
    if (!res.ok) throw new Error(await readError(res, 'Failed to load messages.'));

    const data = await res.json();
    setMessages(data.messages || []);
    return (data.messages || []) as Message[];
  }, [chatId]);

  const saveMessage = useCallback(async (sender: 'user' | 'bot', text: string) => {
    const res = await fetch(`/api/chats/${chatId}/messages`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sender, text }),
    });

    if (!res.ok) throw new Error(await readError(res, 'Failed to save message.'));

    const data = await res.json();
    return data.message as Message;
  }, [chatId]);

  const generateSceneImage = useCallback(async (scenePrompt: string) => {
    const res = await fetch('/api/generate-scene', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        prompt: scenePrompt,
        chatId,
      }),
    });

    if (!res.ok) {
      console.error('Image generation failed:', await res.text());
      return;
    }

    const data = await res.json();
    if (data.chat) setChatData(data.chat);
  }, [chatId]);

  const callAI = useCallback(async (
    history: { role: string; content: string }[],
    rawMsg: string | null,
    action: string | null,
    dialogue: string | null,
    options: { waitForScene?: boolean } = {},
  ) => {
    try {
      setIsLoading(true);
      setStreamingContent('');
      setError(null);

      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action,
          dialogue,
          message: rawMsg,
          history,
          systemContext: {
            characterName: chatData?.characterName || 'Unknown',
            scenario: chatData?.scenario || 'Fantasy',
            language: chatData?.language || 'ID',
          },
        }),
      });

      if (!res.ok) throw new Error(await readError(res, `OpenRouter request failed: ${res.status}`));
      if (!res.body) throw new Error('No stream body returned.');

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      const scenePromises: Promise<void>[] = [];
      let fullReply = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        const chunk = decoder.decode(value, { stream: true });

        if (chunk.includes('data: ')) {
          const lines = chunk.split('\n');

          for (const line of lines) {
            if (line.startsWith('data: ')) {
              try {
                const data = JSON.parse(line.slice(6));

                if (data.__SCENE__) {
                  const promise = generateSceneImage(data.__SCENE__);
                  if (options.waitForScene) scenePromises.push(promise);
                  continue;
                }
              } catch {
                fullReply += line;
                setStreamingContent(prev => prev + line);
              }
            } else if (line.trim()) {
              fullReply += line;
              setStreamingContent(prev => prev + line);
            }
          }
        } else {
          fullReply += chunk;
          setStreamingContent(prev => prev + chunk);
        }
      }

      if (!fullReply.trim()) throw new Error('Empty response from OpenRouter.');

      const saved = await saveMessage('bot', fullReply);
      setMessages(current => [...current.filter(message => message.id !== saved.id), saved]);
      await loadMessages();

      if (options.waitForScene && scenePromises.length > 0) {
        setLoadingStage('painting');
        await Promise.race([
          Promise.allSettled(scenePromises),
          wait(45000),
        ]);
        await loadChat();
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'The model is silent. Please try again.');
    } finally {
      setIsLoading(false);
      setStreamingContent('');
    }
  }, [chatData, generateSceneImage, loadChat, loadMessages, saveMessage]);

  useEffect(() => {
    hasTriggeredGeneration.current = false;
    setChatData(null);
    setMessages([]);

    Promise.all([loadChat(), loadMessages()]).catch((err: unknown) => {
      setError(err instanceof Error ? err.message : 'Failed to load adventure.');
    });
  }, [chatId, loadChat, loadMessages]);

  useEffect(() => {
    if (shouldScrollRef.current) {
      bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
      shouldScrollRef.current = false;
    }
  }, [messages]);

  useEffect(() => {
    if (!chatData?.pendingGeneration || messages.length !== 0 || hasTriggeredGeneration.current) return;

    hasTriggeredGeneration.current = true;
    setShowLoadingOverlay(true);
    setLoadingProgress(12);
    setLoadingStage('generating');
    setFadingOut(false);

    let progress = 12;
    const progressInterval = setInterval(() => {
      progress += Math.random() * 3 + 1;
      if (progress > 72) progress = 72;
      setLoadingProgress(progress);
    }, 450);

    const startGeneration = async () => {
      try {
        const res = await fetch(`/api/chats/${chatId}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ pendingGeneration: false }),
        });

        if (!res.ok) throw new Error(await readError(res, 'Failed to prepare adventure.'));
        const data = await res.json();
        setChatData(data.chat);

        await callAI([], null, null, null, { waitForScene: true });
      } finally {
        clearInterval(progressInterval);
        setLoadingProgress(100);
        setTimeout(() => {
          setFadingOut(true);
          setTimeout(() => setShowLoadingOverlay(false), 700);
        }, 300);
      }
    };

    startGeneration().catch((err: unknown) => {
      setError(err instanceof Error ? err.message : 'Failed to start adventure.');
    });

    return () => clearInterval(progressInterval);
  }, [callAI, chatData?.pendingGeneration, chatId, messages.length]);

  const handleEditStart = (msg: Message) => {
    setEditingMessageId(msg.id);
    setEditText(msg.text);
  };

  const handleEditSave = async () => {
    if (!editingMessageId) return;

    try {
      const res = await fetch(`/api/chats/${chatId}/messages/${editingMessageId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: editText }),
      });

      if (!res.ok) throw new Error(await readError(res, 'Failed to save changes.'));

      const data = await res.json();
      setMessages(current => current.map(msg => msg.id === editingMessageId ? data.message : msg));
      setEditingMessageId(null);
      setEditText('');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to save changes.');
    }
  };

  const handleEditCancel = () => {
    setEditingMessageId(null);
    setEditText('');
  };

  const sendMessage = async (displayMessage: string, action: string, dialogue: string) => {
    if (action !== 'SKIP_TURN') {
      shouldScrollRef.current = true;
      const saved = await saveMessage('user', displayMessage);
      setMessages(current => [...current, saved]);
    }

    const historyPayload = messages.slice(-15).map(msg => ({
      role: msg.sender === 'user' ? 'user' : 'assistant',
      content: msg.text,
    }));

    await callAI(historyPayload, displayMessage, action, dialogue);
  };

  const handleSend = async (e: FormEvent) => {
    e.preventDefault();
    if ((!actionInput.trim() && !dialogueInput.trim()) || isLoading) return;

    const currentAction = actionInput.trim();
    const currentDialogue = dialogueInput.trim();

    setActionInput('');
    setDialogueInput('');

    let displayMessage = '';
    if (currentAction) displayMessage += `*${currentAction}*`;
    if (currentAction && currentDialogue) displayMessage += '\n';
    if (currentDialogue) displayMessage += `"${currentDialogue}"`;

    try {
      await sendMessage(displayMessage, currentAction, currentDialogue);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not send message.');
      setIsLoading(false);
    }
  };

  const handleSkip = async () => {
    if (isLoading) return;

    try {
      await sendMessage('', 'SKIP_TURN', '');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not continue.');
      setIsLoading(false);
    }
  };

  const handleRetry = async () => {
    if (isLoading || messages.length === 0) return;

    const lastMsg = messages[messages.length - 1];
    if (lastMsg.sender !== 'bot') return;

    try {
      setIsLoading(true);
      setError(null);

      const res = await fetch(`/api/chats/${chatId}/messages/${lastMsg.id}`, { method: 'DELETE' });
      if (!res.ok) throw new Error(await readError(res, 'Retry failed.'));

      const messagesExcludingDeleted = messages.slice(0, -1);
      setMessages(messagesExcludingDeleted);

      if (messagesExcludingDeleted.length === 0) {
        await callAI([], null, null, null);
      } else {
        const historyForRetry = messagesExcludingDeleted.slice(-15).map(msg => ({
          role: msg.sender === 'user' ? 'user' : 'assistant',
          content: msg.text,
        }));

        const lastUserMsg = [...messagesExcludingDeleted].reverse().find(m => m.sender === 'user');
        await callAI(historyForRetry, lastUserMsg?.text || '', '', '');
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Retry failed. Please try again.');
      setIsLoading(false);
    }
  };

  return (
    <div className="flex flex-col h-full relative overflow-hidden">
      {showLoadingOverlay && (
        <div className={`fixed inset-0 z-[100] bg-gray-900 flex flex-col items-center justify-center transition-opacity duration-700 ${fadingOut ? 'opacity-0' : 'opacity-100'}`}>
          <div className="text-yellow-500 text-2xl font-serif animate-pulse mb-4">Forging World...</div>
          <div className="w-48 h-1 bg-gray-800 rounded-full overflow-hidden">
            <div
              className="h-full bg-yellow-500 transition-all duration-1000 ease-out"
              style={{ width: `${loadingProgress}%` }}
            />
          </div>
          <div className="text-gray-500 text-sm mt-4 animate-pulse">
            {loadingStage === 'generating' && 'Calling OpenRouter...'}
            {loadingStage === 'painting' && 'Painting scene...'}
          </div>
        </div>
      )}

      {chatData?.sceneImageUrl && (
        <>
          <div
            className="absolute inset-0 bg-cover bg-center bg-no-repeat transition-all duration-1000"
            style={{ backgroundImage: `url(${chatData.sceneImageUrl})` }}
          />
          <div className="absolute inset-0 bg-gradient-to-b from-black/80 via-black/70 to-black/80" />
        </>
      )}

      {error && <Toast message={error} onClose={() => setError(null)} />}

      <div className="flex flex-col h-full relative z-10">
        <style jsx>{`
          .custom-scrollbar::-webkit-scrollbar {
            width: 8px;
          }
          .custom-scrollbar::-webkit-scrollbar-track {
            background: transparent;
          }
          .custom-scrollbar::-webkit-scrollbar-thumb {
            background: rgba(255, 255, 255, 0.1);
            border-radius: 4px;
          }
          .custom-scrollbar::-webkit-scrollbar-thumb:hover {
            background: rgba(255, 255, 255, 0.2);
          }
          .cinematic-fin {
            font-family: 'Playfair Display', serif;
            text-shadow: 0 0 20px rgba(255, 215, 0, 0.5);
          }
        `}</style>

        <div className="flex-1 overflow-y-auto px-4 md:px-0 py-6 custom-scrollbar">
          <div className="max-w-3xl mx-auto space-y-8 pb-80 text-center">
            {messages.map((msg, msgIndex) => {
              if (msg.sender === 'user') {
                const isEditing = editingMessageId === msg.id;
                const cleanText = msg.text.replace(/<\|.*?\|>\s*/g, '').trim();

                return (
                  <div
                    key={msg.id}
                    className="bg-blue-900/20 backdrop-blur-md rounded-xl p-6 border-l-4 border-blue-500 mx-4 md:mx-0 shadow-lg border-y border-r border-blue-500/10 group relative"
                  >
                    <div className="text-blue-400 font-serif text-sm uppercase tracking-[0.2em] mb-3 opacity-90 border-b border-blue-500/20 pb-2 inline-block px-4">
                      {chatData?.characterName || 'Player'}
                    </div>

                    {isEditing ? (
                      <div className="space-y-3">
                        <textarea
                          value={editText}
                          onChange={(e) => setEditText(e.target.value)}
                          className="w-full bg-blue-900/40 text-blue-100 rounded-lg p-3 text-lg leading-relaxed border border-blue-500/30 focus:border-blue-500 focus:outline-none resize-y min-h-[100px]"
                          autoFocus
                        />
                        <div className="flex gap-2 justify-end">
                          <button onClick={handleEditCancel} className="px-4 py-2 text-sm text-gray-400 hover:text-white transition-colors">
                            Cancel
                          </button>
                          <button onClick={handleEditSave} className="px-4 py-2 text-sm bg-blue-600 hover:bg-blue-500 text-white rounded transition-colors">
                            Save
                          </button>
                        </div>
                      </div>
                    ) : (
                      <>
                        <div className="text-blue-100 text-lg leading-relaxed">
                          {formatTextContent(cleanText)}
                        </div>
                        <button
                          onClick={() => handleEditStart(msg)}
                          className="absolute bottom-3 left-3 opacity-0 group-hover:opacity-60 hover:opacity-100 transition-opacity text-blue-400/50 hover:text-blue-400 text-xs"
                          title="Edit message"
                        >
                          edit
                        </button>
                      </>
                    )}
                  </div>
                );
              }

              const blocks = parseMessageBlocks(msg.text);
              const isEditing = editingMessageId === msg.id;

              if (isEditing) {
                return (
                  <div key={msg.id} className="bg-gray-800/50 backdrop-blur-md rounded-xl p-6 mx-4 md:mx-0 shadow-lg border border-yellow-500/20">
                    <div className="text-yellow-500/70 font-serif text-sm uppercase tracking-[0.2em] mb-3 border-b border-yellow-500/20 pb-2">
                      Edit AI Response
                    </div>
                    <textarea
                      value={editText}
                      onChange={(e) => setEditText(e.target.value)}
                      className="w-full bg-gray-900/60 text-gray-100 rounded-lg p-4 text-base leading-relaxed border border-gray-600 focus:border-yellow-500 focus:outline-none resize-y min-h-[200px] font-mono text-sm"
                      autoFocus
                    />
                    <div className="flex gap-2 justify-end mt-3">
                      <button onClick={handleEditCancel} className="px-4 py-2 text-sm text-gray-400 hover:text-white transition-colors">
                        Cancel
                      </button>
                      <button onClick={handleEditSave} className="px-4 py-2 text-sm bg-yellow-600 hover:bg-yellow-500 text-white rounded transition-colors">
                        Save
                      </button>
                    </div>
                  </div>
                );
              }

              return (
                <div key={msg.id} className="space-y-6 relative group">
                  {blocks.map((block, blockIndex) => {
                    if (block.type === 'start') {
                      return (
                        <div key={blockIndex} className="flex flex-col items-center justify-center py-8 opacity-50">
                          <div className="h-px w-24 bg-gradient-to-r from-transparent via-yellow-500 to-transparent mb-2"></div>
                          <span className="text-xs uppercase tracking-[0.5em] text-yellow-500">Start of Story</span>
                          <div className="h-px w-24 bg-gradient-to-r from-transparent via-yellow-500 to-transparent mt-2"></div>
                        </div>
                      );
                    }

                    if (block.type === 'end') {
                      return (
                        <div key={blockIndex} className="flex flex-col items-center justify-center py-12">
                          <h1 className="cinematic-fin text-5xl md:text-7xl text-yellow-500 mb-4 tracking-widest italic font-bold">Fin.</h1>
                          <div className="text-gray-500 text-sm uppercase tracking-widest">Story Completed</div>
                        </div>
                      );
                    }

                    const contentString = block.content.join('\n').trim();
                    if (!contentString) return null;

                    const isNarrator = block.type === 'narrator';

                    return (
                      <div key={blockIndex} className={`backdrop-blur-md rounded-xl p-6 mx-4 md:mx-0 shadow-lg border ${isNarrator ? 'bg-black/20 border-white/5' : 'bg-black/40 border-white/10'}`}>
                        {block.type === 'character' && block.name && (
                          <div className="text-yellow-500 font-serif text-sm uppercase tracking-[0.2em] mb-3 opacity-90 border-b border-white/10 pb-2 inline-block px-4">
                            {block.name}
                          </div>
                        )}
                        <div className={`text-lg leading-relaxed ${isNarrator ? 'text-gray-400 font-serif italic' : 'text-gray-100'}`}>
                          {block.content.filter(line => line.trim()).map((line, lineIndex) => (
                            <div key={lineIndex} className="mb-6 last:mb-0">
                              {formatTextContent(line, isNarrator)}
                            </div>
                          ))}
                        </div>
                      </div>
                    );
                  })}

                  <div className="flex justify-start px-4 -mt-4">
                    <button
                      onClick={() => handleEditStart(msg)}
                      className="opacity-0 group-hover:opacity-50 hover:!opacity-100 transition-opacity text-gray-500 hover:text-yellow-500 text-xs"
                      title="Edit AI response"
                    >
                      edit
                    </button>
                  </div>

                  {messages.length - 1 === msgIndex && msg.sender === 'bot' && !isLoading && (
                    <div className="flex justify-end -mt-4 pb-2 pr-2">
                      <button
                        onClick={handleRetry}
                        className="group flex items-center gap-2 text-xs uppercase tracking-widest text-gray-500 hover:text-red-400 transition-colors opacity-50 hover:opacity-100"
                        title="Retry this response"
                      >
                        <span className="group-hover:translate-x-1 transition-transform">Regenerate</span>
                      </button>
                    </div>
                  )}
                </div>
              );
            })}

            {isLoading && streamingContent && (
              <div className="animate-pulse-fast">
                {parseMessageBlocks(streamingContent).map((block, blockIndex) => {
                  if (block.type === 'start') {
                    return (
                      <div key={`stream-start-${blockIndex}`} className="flex flex-col items-center justify-center py-8 opacity-50 mb-6">
                        <div className="h-px w-24 bg-gradient-to-r from-transparent via-yellow-500 to-transparent mb-2"></div>
                        <span className="text-xs uppercase tracking-[0.5em] text-yellow-500">Start of Story</span>
                        <div className="h-px w-24 bg-gradient-to-r from-transparent via-yellow-500 to-transparent mt-2"></div>
                      </div>
                    );
                  }

                  const contentString = block.content.join('\n').trim();
                  if (!contentString) return null;

                  const isNarrator = block.type === 'narrator';

                  return (
                    <div key={`stream-${blockIndex}`} className={`backdrop-blur-md rounded-xl p-6 mx-4 md:mx-0 shadow-lg border mb-6 ${isNarrator ? 'bg-black/20 border-white/5' : 'bg-black/40 border-white/10'}`}>
                      {block.type === 'character' && block.name && (
                        <div className="text-yellow-500 font-serif text-sm uppercase tracking-[0.2em] mb-3 opacity-90 border-b border-white/10 pb-2 inline-block px-4">
                          {block.name}
                        </div>
                      )}
                      <div className={`text-lg leading-relaxed ${isNarrator ? 'text-gray-400 font-serif italic' : 'text-gray-100'}`}>
                        {block.content.map((line, lineIndex) => (
                          <div key={lineIndex} className="mb-6 last:mb-0">
                            {formatTextContent(line, isNarrator)}
                          </div>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {isLoading && !streamingContent && (
              <div className="flex flex-col items-center gap-2 pt-4 opacity-50">
                <div className="text-yellow-500/50 text-xs uppercase tracking-widest animate-pulse">Generating...</div>
              </div>
            )}

            <div ref={bottomRef} />
          </div>
        </div>

        <div className="absolute bottom-0 left-0 w-full bg-gradient-to-t from-black via-black/90 to-transparent pt-12 pb-6 px-4 md:px-0 pointer-events-none">
          <form onSubmit={handleSend} className="max-w-3xl mx-auto w-full pointer-events-auto">
            <div className="flex flex-col gap-4 bg-black/40 backdrop-blur-md border border-gray-700/50 p-4 rounded-xl shadow-2xl">
              <div className="flex items-center group">
                <label className="w-12 text-blue-400 font-bold text-sm uppercase tracking-wide opacity-70 group-focus-within:opacity-100 transition-opacity">
                  Do
                </label>
                <input
                  type="text"
                  value={actionInput}
                  onChange={(e) => setActionInput(e.target.value)}
                  className="flex-1 bg-transparent border-b border-gray-700 focus:border-blue-500 text-gray-100 py-1 px-2 focus:outline-none transition-colors placeholder:text-gray-600 italic"
                  placeholder="draw my sword and glance at the horizon..."
                />
              </div>

              <div className="flex items-center group">
                <label className="w-12 text-green-400 font-bold text-sm uppercase tracking-wide opacity-70 group-focus-within:opacity-100 transition-opacity">
                  Say
                </label>
                <input
                  type="text"
                  value={dialogueInput}
                  onChange={(e) => setDialogueInput(e.target.value)}
                  className="flex-1 bg-transparent border-b border-gray-700 focus:border-green-500 text-gray-100 py-1 px-2 focus:outline-none transition-colors placeholder:text-gray-600"
                  placeholder="Who goes there?"
                />
              </div>

              <div className="flex justify-between items-center pt-2">
                <button
                  type="button"
                  onClick={handleSkip}
                  disabled={isLoading}
                  className="text-xs uppercase tracking-widest text-gray-400 hover:text-white transition-colors disabled:opacity-30 border border-gray-700 hover:border-gray-500 rounded px-3 py-1"
                >
                  Skip / Continue
                </button>

                <button
                  type="submit"
                  disabled={isLoading}
                  className="text-xs uppercase tracking-widest text-blue-400 hover:text-blue-300 font-bold transition-colors disabled:opacity-30"
                >
                  Press Enter to Send
                </button>
              </div>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
