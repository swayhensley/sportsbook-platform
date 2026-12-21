import type { ComponentType, SVGProps } from "react";

/** Stroke width in viewBox units (24×24). Renders as ~2px at 24px display size. */
export const SPORT_ICON_STROKE = 2;

type SportIconProps = SVGProps<SVGSVGElement> & {
  size?: number;
};

function SportIcon({
  size = 16,
  className,
  children,
  viewBox = "0 0 24 24",
  ...props
}: SportIconProps & { children: React.ReactNode }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox={viewBox}
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
      {...props}
    >
      <g
        stroke="currentColor"
        strokeWidth={SPORT_ICON_STROKE}
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {children}
      </g>
    </svg>
  );
}

/** Football / soccer ball */
export function SoccerBallIcon({ size = 16, className, ...props }: SportIconProps) {
  return (
    <SportIcon size={size} className={className} {...props}>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 4.5L13.6 8.2L12 10L10.4 8.2L12 4.5Z" />
      <path d="M10.4 8.2L7.2 9.4L8 12.8L10.6 14" />
      <path d="M13.6 8.2L16.8 9.4L16 12.8L13.4 14" />
      <path d="M10.6 14L12 16.5L13.4 14" />
    </SportIcon>
  );
}

/** Horse racing — head profile */
export function HorseRacingIcon({ size = 16, className, ...props }: SportIconProps) {
  return (
    <SportIcon size={size} className={className} {...props}>
      <path d="M6 18.5V13.5C6 11.8 7.2 10.2 8.8 9.5L10.2 8.9L9.7 7.2L11.2 5.8L13.2 6.5L14.3 8.2L16.5 8.8C18.2 9.4 19.2 11 19.2 12.8V18.5" />
      <path d="M11.2 5.8L11.8 4.2" />
      <path d="M13.2 6.5L14.8 5.5" />
      <circle cx="16" cy="11" r="0.75" fill="currentColor" stroke="none" />
      <path d="M7 18.5H18" />
    </SportIcon>
  );
}

/** Tennis ball */
export function TennisBallIcon({ size = 16, className, ...props }: SportIconProps) {
  return (
    <SportIcon size={size} className={className} {...props}>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M5.5 9C7.5 6.2 10.5 5 13.5 5.8C15.5 6.3 17 7.5 18 9.2" />
      <path d="M5.5 15C7.5 17.8 10.5 19 13.5 18.2C15.5 17.7 17 16.5 18 14.8" />
    </SportIcon>
  );
}

/** Basketball */
export function BasketballIcon({ size = 16, className, ...props }: SportIconProps) {
  return (
    <SportIcon size={size} className={className} {...props}>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 3.5V20.5" />
      <path d="M3.5 12H20.5" />
      <path d="M5.8 5.8C8.2 8 9.2 9.8 9.2 12C9.2 14.2 8.2 16 5.8 18.2" />
      <path d="M18.2 5.8C15.8 8 14.8 9.8 14.8 12C14.8 14.2 15.8 16 18.2 18.2" />
    </SportIcon>
  );
}

/** Cricket — bat & ball */
export function CricketIcon({ size = 16, className, ...props }: SportIconProps) {
  return (
    <SportIcon size={size} className={className} {...props}>
      <path d="M7 4L8.5 16.5" />
      <path d="M6.2 3.8L8 4.2L8.5 2.8L6.7 2.4L6.2 3.8Z" />
      <path d="M7.5 16.5L6.5 18.5" />
      <circle cx="17" cy="8" r="2.5" />
    </SportIcon>
  );
}

/** Rugby ball */
export function RugbyBallIcon({ size = 16, className, ...props }: SportIconProps) {
  return (
    <SportIcon size={size} className={className} {...props}>
      <ellipse cx="12" cy="12" rx="5" ry="8.5" transform="rotate(-30 12 12)" />
      <path d="M9.5 7.5C12 9 12 15 9.5 16.5" />
      <path d="M12 5.5V18.5" />
    </SportIcon>
  );
}

/** Greyhound racing */
export function GreyhoundIcon({ size = 16, className, ...props }: SportIconProps) {
  return (
    <SportIcon size={size} className={className} {...props}>
      <path d="M5.5 18.5V13.5C5.5 11.6 6.8 10 8.5 9.4L9.8 8.9L9.3 7.2L10.8 5.8L12.6 6.4L13.6 8L15.8 8.5C17.5 9 18.5 10.5 18.5 12.4V18.5" />
      <path d="M10.8 5.8L11.2 4.4" />
      <path d="M15.8 9L17.6 8.2" />
      <circle cx="15" cy="10.5" r="0.75" fill="currentColor" stroke="none" />
      <path d="M6.5 18.5H17.5" />
    </SportIcon>
  );
}

/** Virtual sports — monitor */
export function VirtualSportsIcon({ size = 16, className, ...props }: SportIconProps) {
  return (
    <SportIcon size={size} className={className} {...props}>
      <rect x="3.5" y="5.5" width="17" height="11" rx="1.5" />
      <path d="M9.5 20H14.5" />
      <path d="M12 16.5V20" />
      <path d="M9.5 13.5L12 9L14.5 13.5H9.5Z" />
    </SportIcon>
  );
}

/** Price boost — rocket */
export function PriceBoostIcon({ size = 16, className, ...props }: SportIconProps) {
  return (
    <SportIcon size={size} className={className} {...props}>
      <path d="M12 4L13.8 9H10.2L12 4Z" />
      <path d="M12 9V16" />
      <path d="M9 13.5L12 17L15 13.5" />
      <path d="M7.5 19.5H16.5" />
      <path d="M5 11.5L6.8 9.8" />
      <path d="M19 11.5L17.2 9.8" />
    </SportIcon>
  );
}

/** Esports football */
export function EsportsFootballIcon({ size = 16, className, ...props }: SportIconProps) {
  return (
    <SportIcon size={size} className={className} {...props}>
      <circle cx="9.5" cy="12" r="6" />
      <path d="M9.5 7.5L10.6 9.8L9.5 11L8.4 9.8L9.5 7.5Z" />
      <rect x="15.5" y="9.5" width="5" height="4" rx="1" />
      <circle cx="16.5" cy="11.5" r="0.6" fill="currentColor" stroke="none" />
      <circle cx="19" cy="11.5" r="0.6" fill="currentColor" stroke="none" />
    </SportIcon>
  );
}

/** Live / in-play pulse */
export function LiveSportIcon({ size = 16, className, ...props }: SportIconProps) {
  return (
    <SportIcon size={size} className={className} {...props}>
      <circle cx="12" cy="12" r="2.5" fill="currentColor" stroke="none" />
      <path d="M5 12H8.5" />
      <path d="M15.5 12H19" />
      <path d="M12 5V8.5" />
      <path d="M12 15.5V19" />
    </SportIcon>
  );
}

/** American football — oval with laces */
export function AmericanFootballIcon({ size = 16, className, ...props }: SportIconProps) {
  return (
    <SportIcon size={size} className={className} {...props}>
      <ellipse cx="12" cy="12" rx="8.5" ry="5.5" />
      <path d="M12 8V16" />
      <path d="M9.5 10H14.5" />
      <path d="M9.5 12.5H14.5" />
      <path d="M9.5 15H14.5" />
    </SportIcon>
  );
}

/** Baseball — ball with stitches */
export function BaseballIcon({ size = 16, className, ...props }: SportIconProps) {
  return (
    <SportIcon size={size} className={className} {...props}>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M6.5 7.5C8.5 10.5 8.5 13.5 6.5 16.5" />
      <path d="M17.5 7.5C15.5 10.5 15.5 13.5 17.5 16.5" />
    </SportIcon>
  );
}

/** Boxing — glove */
export function BoxingIcon({ size = 16, className, ...props }: SportIconProps) {
  return (
    <SportIcon size={size} className={className} {...props}>
      <path d="M8 18V12.5C8 9.8 9.8 7.5 12.5 7.5C14.8 7.5 16.5 9 16.5 11.2V14.5" />
      <path d="M8 14.5H16.5" />
      <path d="M10.5 7.5V5.5" />
      <path d="M8 12.5H6.5" />
    </SportIcon>
  );
}

/** Darts — board */
export function DartsIcon({ size = 16, className, ...props }: SportIconProps) {
  return (
    <SportIcon size={size} className={className} {...props}>
      <circle cx="12" cy="12" r="8.5" />
      <circle cx="12" cy="12" r="4.5" />
      <circle cx="12" cy="12" r="1" fill="currentColor" stroke="none" />
    </SportIcon>
  );
}

/** Esports — gamepad */
export function EsportsIcon({ size = 16, className, ...props }: SportIconProps) {
  return (
    <SportIcon size={size} className={className} {...props}>
      <path d="M6.5 9.5H17.5C19 9.5 20 10.5 20 12V14C20 15.5 19 16.5 17.5 16.5H6.5C5 16.5 4 15.5 4 14V12C4 10.5 5 9.5 6.5 9.5Z" />
      <path d="M8.5 12V14" />
      <path d="M7.5 13H9.5" />
      <circle cx="15.5" cy="13" r="0.75" fill="currentColor" stroke="none" />
      <circle cx="17.5" cy="13" r="0.75" fill="currentColor" stroke="none" />
    </SportIcon>
  );
}

/** Handball — player throwing */
export function HandballIcon({ size = 16, className, ...props }: SportIconProps) {
  return (
    <SportIcon size={size} className={className} {...props}>
      <circle cx="16.5" cy="7.5" r="2.5" />
      <path d="M6 18.5C6 15 8 12 11.5 10.5" />
      <path d="M11.5 10.5L15.5 8" />
      <path d="M8 18.5H14" />
    </SportIcon>
  );
}

/** Ice hockey — stick & puck */
export function IceHockeyIcon({ size = 16, className, ...props }: SportIconProps) {
  return (
    <SportIcon size={size} className={className} {...props}>
      <path d="M5.5 18.5L13.5 6.5" />
      <path d="M13.5 6.5L16.5 5.5" />
      <ellipse cx="17.5" cy="17" rx="2.5" ry="1.2" />
    </SportIcon>
  );
}

/** MMA — octagon */
export function MmaIcon({ size = 16, className, ...props }: SportIconProps) {
  return (
    <SportIcon size={size} className={className} {...props}>
      <path d="M9 4.5H15L18.5 8V16L15 19.5H9L5.5 16V8L9 4.5Z" />
      <path d="M9.5 12H14.5" />
      <path d="M12 9.5V14.5" />
    </SportIcon>
  );
}

/** Table tennis — paddle & ball */
export function TableTennisIcon({ size = 16, className, ...props }: SportIconProps) {
  return (
    <SportIcon size={size} className={className} {...props}>
      <ellipse cx="9" cy="12" rx="3.5" ry="5" />
      <path d="M9 7V17" />
      <circle cx="17" cy="9.5" r="2.5" />
    </SportIcon>
  );
}

/** Volleyball */
export function VolleyballIcon({ size = 16, className, ...props }: SportIconProps) {
  return (
    <SportIcon size={size} className={className} {...props}>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 3.5V20.5" />
      <path d="M5.5 8.5L18.5 8.5" />
      <path d="M5.5 15.5L18.5 15.5" />
      <path d="M6.5 6L17.5 18" />
      <path d="M17.5 6L6.5 18" />
    </SportIcon>
  );
}

/** Lookup map for sport slugs → icons */
export const SPORT_ICON_BY_SLUG: Record<string, ComponentType<SportIconProps>> = {
  soccer: SoccerBallIcon,
  football: SoccerBallIcon,
  futsal: SoccerBallIcon,
  "american-football": AmericanFootballIcon,
  baseball: BaseballIcon,
  basketball: BasketballIcon,
  boxing: BoxingIcon,
  cricket: CricketIcon,
  darts: DartsIcon,
  esports: EsportsIcon,
  handball: HandballIcon,
  "ice-hockey": IceHockeyIcon,
  mma: MmaIcon,
  rugby: RugbyBallIcon,
  "rugby-league": RugbyBallIcon,
  "table-tennis": TableTennisIcon,
  tennis: TennisBallIcon,
  volleyball: VolleyballIcon,
  "horse-racing": HorseRacingIcon,
  greyhounds: GreyhoundIcon,
  virtuals: VirtualSportsIcon,
};

/** Default icon when slug is unknown */
export const DefaultSportIcon = SoccerBallIcon;
