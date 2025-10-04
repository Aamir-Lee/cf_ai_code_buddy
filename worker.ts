// DurableObjectState is available globally in Cloudflare Workers

// -----------------------------------
// Durable Object: Chat
// -----------------------------------
export class Chat {
  state: any;
  env: any;

  constructor(state: any, env: any) {
    this.state = state;
    this.env = env;
  }

  // Fetch handler for this DO with memory management
  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname === "/do/test") {
      return new Response("Chat DO alive 🚀");
    }

    if (url.pathname === "/get-history") {
      // Get conversation history from storage
      const messages = await this.state.storage.get("messages") || [];
      return Response.json({ messages });
    }

    if (url.pathname === "/save-message" && request.method === "POST") {
      // Save a message to conversation history
      const message = await request.json();
      const messages = await this.state.storage.get("messages") || [];
      messages.push(message);
      
      // Keep only last 20 messages to prevent memory overflow
      if (messages.length > 20) {
        messages.splice(0, messages.length - 20);
      }
      
      await this.state.storage.put("messages", messages);
      return new Response("Message saved");
    }

    return new Response("Not found in DO", { status: 404 });
  }
}

// -----------------------------------
// Main Worker fetch handler
// -----------------------------------
export default {
  async fetch(request: Request, env: any) {
    const url = new URL(request.url);

    // Root API check
    if (url.pathname === "/api/") {
      return Response.json({ name: "CodeBuddy Worker AI" });
    }

    // /api/chat endpoint
    if (url.pathname === "/api/chat" && request.method === "POST") {
      const { message } = (await request.json()) as { message: string };

      try {
        // Get Durable Object stub
        const id = env.SESSION_DO.idFromName("chat");
        const obj = env.SESSION_DO.get(id);

        // Optionally, you can call the DO for state management
        // For now, we just use AI directly
        console.log("Attempting to use model: @cf/meta/llama-3.1-8b-instruct");
        
        // Get conversation history from Durable Object
        const conversationHistory = await obj.fetch(new Request("http://localhost/get-history"));
        const history = await conversationHistory.json();
        
        // Build messages array with history
        const messages = [
          { role: "system", content: "You are CodeBuddy, a concise coding assistant." },
          ...history.messages,
          { role: "user", content: message },
        ];
        
        // Use Llama 3.1 (closest to 3.3 available)
        const response = await env.AI.run(
          "@cf/meta/llama-3.1-8b-instruct",
          { messages }
        );

        // Extract response from the correct format
        const reply = response?.response || "No reply.";
        
        // Save conversation to Durable Object
        await obj.fetch(new Request("http://localhost/save-message", {
          method: "POST",
          body: JSON.stringify({ role: "user", content: message })
        }));
        await obj.fetch(new Request("http://localhost/save-message", {
          method: "POST", 
          body: JSON.stringify({ role: "assistant", content: reply })
        }));
        
        return Response.json({ reply });
      } catch (error: any) {
        console.error(error);
        return Response.json({ reply: "Error talking to AI" }, { status: 500 });
      }
    }

    return new Response("Not Found", { status: 404 });
  },
};
