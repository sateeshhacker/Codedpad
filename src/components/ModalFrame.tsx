'use client';

import { useEffect, useRef, type ReactNode } from 'react';

export default function ModalFrame({ children, titleId, onClose }: {
  children: ReactNode;
  titleId: string;
  onClose?: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog ref={ref} aria-labelledby={titleId} className="pad-dialog"
      onCancel={event => { event.preventDefault(); onClose?.(); }}>
      {children}
    </dialog>
  );
}
