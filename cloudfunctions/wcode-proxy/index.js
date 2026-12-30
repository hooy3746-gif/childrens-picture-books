const {createAiProxyHandlers} = require('./ai-proxy')

const proxyHandlers = createAiProxyHandlers({
  tag: 'wcode-proxy'
})

exports.main = (event) => {
  return proxyHandlers.handleEvent(event)
}
