import React from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, useLocation, useNavigate } from 'react-router-dom';
import { App } from './App.js';
import './styles.css';
function RoutedApp(){const loc=useLocation(), navigate=useNavigate();return React.createElement(App,{location:loc.pathname+loc.search,navigate});}
createRoot(document.getElementById('root')).render(React.createElement(BrowserRouter,null,React.createElement(RoutedApp)));
