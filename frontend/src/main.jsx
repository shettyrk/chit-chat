import { createRoot } from 'react-dom/client';
import { ApiProvider } from './context/ApiContext';
import { Root } from './App';
import './styles.css';

createRoot(document.getElementById('root')).render(
  <ApiProvider>
    <Root />
  </ApiProvider>
);
