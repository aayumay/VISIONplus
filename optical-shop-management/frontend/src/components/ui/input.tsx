import * as React from 'react';
import { cn } from '@/lib/utils';

export interface InputProps extends React.ComponentProps<'input'> {
  onEnterAdvance?: (direction: 1 | -1) => void;
}

const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ className, type, onEnterAdvance, onKeyDown, ...props }, ref) => {
    const handleKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
      onKeyDown?.(event);
      if (event.defaultPrevented) return;
      if (
        onEnterAdvance &&
        event.key === 'Enter' &&
        !event.ctrlKey &&
        !event.metaKey &&
        !event.altKey
      ) {
        event.preventDefault();
        onEnterAdvance(event.shiftKey ? -1 : 1);
      }
    };

    return (
      <input
        type={type}
        className={cn(
          'flex h-9 w-full rounded-lg border border-[#E5E7EB] bg-white px-3 py-1 text-sm text-[#111315] transition-colors file:border-0 file:bg-transparent file:text-sm file:font-medium placeholder:text-[#9CA3AF] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2A9D8F] focus-visible:border-[#2A9D8F] disabled:cursor-not-allowed disabled:bg-[#F6F8F9] disabled:opacity-60',
          className
        )}
        ref={ref}
        onKeyDown={onEnterAdvance || onKeyDown ? handleKeyDown : undefined}
        {...props}
      />
    );
  }
);
Input.displayName = 'Input';

export { Input };
