"use client";

import { useState } from "react";
import Image, { type ImageProps } from "next/image";

interface FestivalImageProps extends Omit<ImageProps, "onError"> {
  fallback?: React.ReactNode;
}

export function FestivalImage({ fallback = null, alt, ...props }: FestivalImageProps) {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return <>{fallback}</>;
  }

  return (
    <Image
      {...props}
      alt={alt}
      unoptimized
      onError={() => setFailed(true)}
    />
  );
}
