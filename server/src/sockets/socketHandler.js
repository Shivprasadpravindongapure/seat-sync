function setupSocketHandlers(io) {
  io.on('connection', (socket) => {
    socket.on('join_route', (routeInfo) => {
      const room = routeInfo && routeInfo.routeId ? `route:${routeInfo.routeId}` : 'route:default';
      socket.join(room);
    });
  });
}

module.exports = { setupSocketHandlers };
