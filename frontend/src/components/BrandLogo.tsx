import { siteConfig } from "../config/site";

interface Props {
  size?: "xs" | "sm" | "md" | "lg";
  shape?: "square" | "circle";
  alt?: string;
  className?: string;
}

const SIZE_CLASSES = {
  xs: "h-5 w-5 p-[3px]",
  sm: "h-6 w-6 p-[4px]",
  md: "h-7 w-7 p-[5px]",
  lg: "h-8 w-8 p-[6px]",
} as const;

export default function BrandLogo({
  size = "md",
  shape = "square",
  alt = `${siteConfig.brand.name} logo`,
  className = "",
}: Props) {
  const radius = shape === "circle" ? "rounded-full" : "rounded-field";
  return (
    <span
      aria-hidden="true"
      className={`inline-flex shrink-0 items-center justify-center border border-base-300 bg-white shadow-2xs ${radius} ${SIZE_CLASSES[size]} ${className}`}
    >
      <img
        src={siteConfig.brand.logoDefault}
        alt={alt}
        className="h-full w-full object-contain"
      />
    </span>
  );
}
