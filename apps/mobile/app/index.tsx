import { Redirect } from 'expo-router';
import { useEffect, useState } from 'react';
import { getToken } from '../src/api';

export default function Index() {
  const [state, setState] = useState<'loading' | 'in' | 'out'>('loading');
  useEffect(() => { getToken().then((t) => setState(t ? 'in' : 'out')); }, []);
  if (state === 'loading') return null;
  return <Redirect href={state === 'in' ? '/(tabs)' : '/login'} />;
}
