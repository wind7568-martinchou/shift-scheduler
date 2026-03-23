import axios from 'axios';

const api = axios.create({
  baseURL: '/api', // Uses relative URL - works on any host
  headers: {
    'Content-Type': 'application/json',
  },
});

export default api;
