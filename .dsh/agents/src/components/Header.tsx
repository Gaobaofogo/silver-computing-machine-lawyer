import React from 'react';

export const Header: React.FC = () => (
  <header className="escritorio-header">
    <div className="site-title">Escritorio</div>
    <nav>
      <a href="/">Home</a>
      <a href="/documents">Documents</a>
    </nav>
  </header>
);