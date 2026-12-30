const {createAiProxyHandlers} = require('./ai-proxy')

const proxyHandlers = createAiProxyHandlers({
  tag: 'ai-proxy'
})

exports.main = (event) => {
  return proxyHandlers.handleEvent(event)
}
