import React, { useState } from 'react';
import Checkin from './Checkin';
import Dashboard from './Dashboard';
import VoiceInput from './VoiceInput';
import Goals from './Goals';

type Tab = 'checkin' | 'dashboard' | 'voice' | 'goals';

export default function App() {
  const [tab, setTab] = useState<Tab>('checkin');
  const tabs: [Tab, string][] = [
    ['checkin', 'Daily Check-in'],
    ['dashboard', 'Dashboard'],
    ['voice', 'Spracheingabe'],
    ['goals', 'Ziele'],
  ];
  return (
    <div style={{ maxWidth: 1000, margin: '0 auto', padding: 16 }}>
      <h1>LifeOS 2027</h1>
      <nav>
        {tabs.map(([id, label]) => (
          <button key={id} className={tab === id ? 'on' : ''} onClick={() => setTab(id)}>{label}</button>
        ))}
      </nav>
      {tab === 'checkin' && <Checkin />}
      {tab === 'dashboard' && <Dashboard />}
      {tab === 'voice' && <VoiceInput />}
      {tab === 'goals' && <Goals />}
    </div>
  );
}
