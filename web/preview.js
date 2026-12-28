const { startServer } = require('./server');
const history = require('../api/history');
const prediction = require('../api/prediction');

const server = startServer(Number(process.env.PORT || 4174), { history, prediction });
server.once('listening', () => console.log('http://127.0.0.1:' + server.address().port));
