import type { CSSProperties, ReactNode } from "react";
import "./skeleton.css";

type SkeletonProps = {
  width?: string | number;
  height?: string | number;
  radius?: string;
  className?: string;
};

export function Skeleton({
  width,
  height,
  radius,
  className = "",
}: SkeletonProps) {
  const style = {
    "--skeleton-width": typeof width === "number" ? `${width}px` : width,
    "--skeleton-height": typeof height === "number" ? `${height}px` : height,
    "--skeleton-radius": radius,
  } as CSSProperties;
  return <span aria-hidden="true" className={`skeleton ${className}`} style={style} />;
}

export function SkeletonLines({ lines = 3 }: { lines?: number }) {
  return (
    <div className="skeleton-lines" aria-hidden="true">
      {Array.from({ length: lines }, (_, index) => (
        <Skeleton key={index} width={index === lines - 1 ? "62%" : "100%"} height={12} />
      ))}
    </div>
  );
}

export function TableSkeleton({ rows = 6, columns = 5 }: { rows?: number; columns?: number }) {
  const tableStyle = { "--skeleton-columns": columns } as CSSProperties;
  return (
    <div className="skeleton-table" style={tableStyle} role="status" aria-label="Đang tải dữ liệu">
      <div className="skeleton-table-head">
        {Array.from({ length: columns }, (_, index) => <Skeleton key={index} height={12} width={index === 0 ? "72%" : "58%"} />)}
      </div>
      {Array.from({ length: rows }, (_, row) => (
        <div className="skeleton-table-row" key={row}>
          {Array.from({ length: columns }, (_, column) => (
            <Skeleton key={column} height={row % 3 === 0 ? 14 : 12} width={column === 0 ? "84%" : `${52 + ((row + column) % 4) * 10}%`} />
          ))}
        </div>
      ))}
    </div>
  );
}

export function PageSkeleton({ role = "admin" }: { role?: "admin" | "student" | "lecturer" }) {
  return (
    <section className={`page-skeleton page-skeleton-${role}`} role="status" aria-label="Đang tải trang">
      <div className="page-skeleton-heading">
        <div>
          <Skeleton width={role === "student" ? 235 : 285} height={30} radius="8px" />
          <Skeleton width={role === "student" ? 320 : 410} height={13} radius="6px" />
        </div>
        <Skeleton width={132} height={42} radius="6px" />
      </div>
      <div className="page-skeleton-cards">
        <Skeleton height={86} />
        <Skeleton height={86} />
        <Skeleton height={86} />
      </div>
      <div className="page-skeleton-panel">
        <div className="page-skeleton-panel-heading">
          <Skeleton width={180} height={17} />
          <Skeleton width={116} height={36} radius="6px" />
        </div>
        <TableSkeleton rows={5} columns={role === "student" ? 4 : 5} />
      </div>
    </section>
  );
}

export function LoadingStatus({ children = "Đang tải dữ liệu…" }: { children?: ReactNode }) {
  return (
    <div className="loading-status" role="status">
      <SkeletonLines lines={3} />
      <span className="loading-status-label">{children}</span>
    </div>
  );
}
