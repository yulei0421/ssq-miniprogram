const { startServer } = require('./server');
const history = require('../api/history');

const server = startServer(Number(process.env.PORT || 4174), history);
server.once('listening', () => console.log('http://127.0.0.1:' + server.address().port));
