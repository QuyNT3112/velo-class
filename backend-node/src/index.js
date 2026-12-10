require('dotenv').config();
const { createServer } = require('./server');

const PORT = Number(process.env.PORT || 4000);
const { httpServer } = createServer();

httpServer.listen(PORT, () => {
  console.log(`VeloClass Realtime Server listening on port ${PORT}`);
});
