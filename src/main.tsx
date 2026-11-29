import { createRoot } from 'react-dom/client';
import { RouterProvider } from 'react-router/dom';
import { router } from './app/router';
import { openSharedAtlas } from './app/legacy-atlas-link';
import './styles/directory.css';
import './styles/globals.css';

openSharedAtlas();
window.addEventListener('hashchange', openSharedAtlas);
createRoot(document.getElementById('root')!).render(<RouterProvider router={router} />);
