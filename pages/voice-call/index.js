Page({
  data: {
    callStatus: '准备通话',
    callDuration: '',
    isCalling: false,
    callType: 'story',
    callHistory: []
  },

  setCallType(e) {
    this.setData({ callType: e.currentTarget.dataset.type });
  },

  startCall() {
    if (this.data.isCalling) {
      this.endCall();
    } else {
      this.beginCall();
    }
  },

  beginCall() {
    this.setData({ isCalling: true, callStatus: '通话中', callDuration: '00:00' });
    this.timer = setInterval(() => {
      const sec = (this.data.callDuration || '00:00').split(':');
      let total = parseInt(sec[0]) * 60 + parseInt(sec[1]) + 1;
      const m = String(Math.floor(total / 60)).padStart(2, '0');
      const s = String(total % 60).padStart(2, '0');
      this.setData({ callDuration: `${m}:${s}` });
    }, 1000);
  },

  endCall() {
    clearInterval(this.timer);
    const history = [{
      id: Date.now(),
      type: this.data.callType,
      duration: this.data.callDuration,
      date: new Date().toLocaleDateString()
    }, ...this.data.callHistory.slice(0, 19)];
    this.setData({ isCalling: false, callStatus: '通话结束', callDuration: '', callHistory: history });
  }
});
