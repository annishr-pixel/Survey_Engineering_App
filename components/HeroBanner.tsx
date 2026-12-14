import { Sun } from "lucide-react";
import { Card, CardBody } from "@/components/ui/card";

export interface HeroBannerProps {
  title: string;
  subtitle: string;
  children?: React.ReactNode;
}

/**
 * Standard page header used on every main page: centred solar badge,
 * .page-title / .page-subtitle type scale, shared gradient surface.
 */
export function HeroBanner({ title, subtitle, children }: HeroBannerProps) {
  return (
    <Card className="overflow-hidden border-blue-100 bg-gradient-to-r from-blue-50 via-white to-green-50 dark:border-slate-700 dark:from-slate-800 dark:via-slate-800/80 dark:to-slate-800">
      <CardBody className="p-0">
        <div className="flex flex-col items-center gap-4 p-6 text-center sm:p-8">
          <span className="flex h-12 w-12 items-center justify-center rounded-full bg-gradient-to-br from-amber-300 to-brand text-white shadow-md ring-4 ring-amber-100/60 dark:ring-amber-400/20">
            <Sun className="h-6 w-6" aria-hidden />
          </span>
          <div className="max-w-3xl">
            <h1 className="page-title">{title}</h1>
            <p className="page-subtitle">{subtitle}</p>
            {children && <div className="mt-4">{children}</div>}
          </div>
        </div>
      </CardBody>
    </Card>
  );
}
