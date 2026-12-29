import type { CSSProperties } from "react";
import {
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ArrowUpRight,
  CaretDown,
  CaretUp,
  ChatCircle,
  Check,
  Copy,
  DotsThreeVertical,
  FileText,
  Highlighter,
  LockSimple,
  MagnifyingGlass,
  Minus,
  Paperclip,
  PencilSimple,
  Plus,
  Question,
  ShieldCheck,
  SidebarSimple,
  Stop,
  Trash,
  UploadSimple,
  X,
} from "@phosphor-icons/react/dist/ssr";

type PhosphorIcon = React.ComponentType<{
  size?: number | string;
  weight?: "thin" | "light" | "regular" | "bold" | "fill" | "duotone";
  className?: string;
  style?: CSSProperties;
  "aria-hidden"?: boolean | "true" | "false";
}>;

export interface IconProps {
  size?: number;
  className?: string;
  style?: CSSProperties;
  "aria-hidden"?: boolean | "true" | "false";
}

function createIcon(Component: PhosphorIcon, mirror = false) {
  return function Icon({ size = 18, style, ...props }: IconProps) {
    return (
      <Component
        size={size}
        weight="regular"
        style={
          mirror ? { transform: "scaleX(-1)", ...style } : style
        }
        {...props}
      />
    );
  };
}

export const PanelLeftIcon = createIcon(SidebarSimple);
export const PanelRightIcon = createIcon(SidebarSimple, true);
export const PlusIcon = createIcon(Plus);
export const MessageSquareIcon = createIcon(ChatCircle);
export const PencilIcon = createIcon(PencilSimple);
export const TrashIcon = createIcon(Trash);
export const ShieldIcon = createIcon(ShieldCheck);
export const LockIcon = createIcon(LockSimple);
export const PaperclipIcon = createIcon(Paperclip);
export const ArrowUpIcon = createIcon(ArrowUp);
export const UploadIcon = createIcon(UploadSimple);
export const FileTextIcon = createIcon(FileText);
export const XIcon = createIcon(X);
export const CheckIcon = createIcon(Check);
export const CopyIcon = createIcon(Copy);
export const MoreIcon = createIcon(DotsThreeVertical);
export const SearchIcon = createIcon(MagnifyingGlass);
export const ArrowUpRightIcon = createIcon(ArrowUpRight);
export const ArrowLeftIcon = createIcon(ArrowLeft);
export const ArrowRightIcon = createIcon(ArrowRight);
export const HighlighterIcon = createIcon(Highlighter);
export const MinusIcon = createIcon(Minus);
export const StopIcon = createIcon(Stop);
export const ChevronUpIcon = createIcon(CaretUp);
export const ChevronDownIcon = createIcon(CaretDown);
export const HelpIcon = createIcon(Question);

export const SidebarOpenIcon = ({
  size = 18,
  className,
  style,
}: IconProps) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    aria-hidden="true"
    className={className}
    style={style}
  >
    <path
      fillRule="evenodd"
      clipRule="evenodd"
      fill="currentColor"
      d="M5.5 3.5h13a3 3 0 0 1 3 3v11a3 3 0 0 1-3 3h-13a3 3 0 0 1-3-3v-11a3 3 0 0 1 3-3Zm5 2.75a1.5 1.5 0 0 0-1.5 1.5v8.5a1.5 1.5 0 0 0 1.5 1.5h7.5a1.5 1.5 0 0 0 1.5-1.5v-8.5a1.5 1.5 0 0 0-1.5-1.5H10.5Z"
    />
  </svg>
);

export const SidebarClosedIcon = ({
  size = 18,
  className,
  style,
}: IconProps) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    aria-hidden="true"
    className={className}
    style={style}
  >
    <rect x="2.5" y="4" width="2.4" height="16" rx="1.2" fill="currentColor" />
    <rect
      x="7.5"
      y="4"
      width="14"
      height="16"
      rx="3"
      stroke="currentColor"
      strokeWidth="2.4"
    />
  </svg>
);
