import React from 'react';
import Icon from './Icon';
export default function Modal({ title, children, onClose, className = '' }) {
  return <div className={`modal-backdrop ${className}`.trim()} onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
    <section className="modal-sheet" aria-modal="true" role="dialog"><div className="sheet-handle" />
      <header className="modal-header"><h2>{title}</h2><button className="icon-button" type="button" onClick={onClose}><Icon name="close" /></button></header>{children}
    </section>
  </div>;
}
