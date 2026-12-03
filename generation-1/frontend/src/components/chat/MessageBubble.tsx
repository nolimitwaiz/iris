'use client';
import { cn } from '@/lib/utils';
import { ToolResultCard } from './ToolResultCard';
import type { ChatMessage } from '@/lib/types';

interface Props {
  message: ChatMessage;
}

export function MessageBubble({ message }: Props) {
  const isUser = message.role === 'user';

  return (
    <div className={cn('flex flex-col', isUser ? 'items-end' : 'items-start')}>
      {/* Image */}
      {message.image && (
        <div className="max-w-[75%] mb-1.5">
          <img
            src={message.image}
            alt="Shared photo"
            className="rounded-2xl max-h-[240px] object-cover shadow-sm"
          />
        </div>
      )}

      {/* Tool result cards */}
      {!isUser && message.toolResults && message.toolResults.length > 0 && (
        <div className="max-w-[85%] mb-1.5">
          {message.toolResults.map((tr, i) => (
            <ToolResultCard key={i} tool={tr.tool} data={tr.data} />
          ))}
        </div>
      )}

      {/* Text bubble */}
      {message.content && message.content !== '[Photo sent]' && (
        <div
          className={cn(
            'max-w-[85%] rounded-2xl px-4 py-2.5 text-[14px] leading-relaxed',
            isUser
              ? 'bg-primary text-white rounded-br-sm'
              : 'bg-card text-foreground rounded-bl-sm border border-border/50'
          )}
        >
          <div className="whitespace-pre-wrap">{message.content}</div>
        </div>
      )}
    </div>
  );
}
