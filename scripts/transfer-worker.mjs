// Test worker. Only the child process itself can be interrupted.
import { Order } from "../dist/drill/src/transfer/order.js";

import { Provider } from "../dist/drill/src/transfer/providers.js";

const [, , directory, mode] = process.argv;
if (!directory || !["resume", "H42", "D42", "before-H42", "before-D42"].includes(mode)) throw new Error("Expected a drill mode");
const apply = Provider.prototype.apply;
Provider.prototype.apply = function (receipt) {
  if ("before-" + this.key === mode) process.kill(process.pid, "SIGKILL");
  return apply.call(this, receipt);
};
const order = new Order(directory);
try {
  for (let i = 0; i < 3; i++) {
    const review = order.inspect();
    if (review.decision !== "ready" && review.decision !== "lookup") break;
    order.advance("none", key => {
      if (key === mode) process.kill(process.pid, "SIGKILL");
    });
  }
  console.log(order.inspect().decision);
} finally {
  order.close();
}
