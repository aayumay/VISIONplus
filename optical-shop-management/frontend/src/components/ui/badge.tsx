import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

const badgeVariants = cva(
  'inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-medium transition-colors',
  {
    variants: {
      variant: {
        default: 'border-transparent bg-[#111315] text-white',
        secondary: 'border-[#E5E7EB] bg-[#F6F8F9] text-[#111315]',
        teal: 'border-[#2A9D8F]/20 bg-[#E6F6F4] text-[#2A9D8F]',
        blush: 'border-[#9F1239]/15 bg-[#FCE7EA] text-[#9F1239]',
        outline: 'border-[#E5E7EB] bg-white text-[#6B7280]',
      },
    },
    defaultVariants: {
      variant: 'secondary',
    },
  }
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {}

function Badge({ className, variant, ...props }: BadgeProps) {
  return (
    <span className={cn(badgeVariants({ variant }), className)} {...props} />
  );
}

export { Badge, badgeVariants };
