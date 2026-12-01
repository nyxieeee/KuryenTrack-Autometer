import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { AppErrorBoundary, FeedbackLayer } from './Interface';
import { App } from './App';
import './styles.css';

createRoot(document.getElementById('root')!).render(<StrictMode><BrowserRouter><AppErrorBoundary><FeedbackLayer><App/></FeedbackLayer></AppErrorBoundary></BrowserRouter></StrictMode>);
