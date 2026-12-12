// Test worker. Only the child process itself can be interrupted.
import { Order } from "../dist/drill/src/transfer/order.js";

const [, , directory, mode] = process.argv;
if (!directory || !["resume", "H42", "D42"].includes(mode)) throw new Error("Expected a drill mode");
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
