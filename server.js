import express from "express";
import { fileURLToPath } from "node:url";

const app = express();
const port = Number(process.env.PORT) || 3000;
const publicDir = fileURLToPath(new URL("./public/", import.meta.url));
const indexHtmlPath = fileURLToPath(
  new URL("./public/index.html", import.meta.url),
);
const serviceNamespace = "http://example.com/fake-soap";
const soapEndpoint =
  process.env.SOAP_PUBLIC_URL || `http://localhost:${port}/soap`;
const soapUrl = new URL(soapEndpoint);
const soap11Namespace = "http://schemas.xmlsoap.org/soap/envelope/";
const soap12Namespace = "http://www.w3.org/2003/05/soap-envelope";

app.use((req, res, next) => {
  res.set("Access-Control-Allow-Origin", "*");
  res.set("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.set("Access-Control-Allow-Headers", "Content-Type, SOAPAction");

  if (req.method === "OPTIONS") {
    return res.sendStatus(204);
  }

  return next();
});

app.use(
  express.text({
    type: ["text/*", "application/xml", "application/soap+xml"],
    limit: "1mb",
  }),
);

app.get("/", (req, res) => {
  return res.sendFile(indexHtmlPath);
});

app.use(express.static(publicDir));

function escapeXml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

function decodeXml(value) {
  return value.replace(
    /&(#x[\da-f]+|#\d+|amp|lt|gt|quot|apos);/gi,
    (entity, name) => {
      const entities = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
      if (name[0] === "#") {
        const codePoint =
          name[1].toLowerCase() === "x"
            ? Number.parseInt(name.slice(2), 16)
            : Number.parseInt(name.slice(1), 10);
        return Number.isInteger(codePoint) &&
          codePoint >= 0 &&
          codePoint <= 0x10ffff
          ? String.fromCodePoint(codePoint)
          : entity;
      }
      return entities[name.toLowerCase()] ?? entity;
    },
  );
}

function findElement(xml, localName) {
  const name = `(?:[\\w.-]+:)?${localName}`;
  const match = xml.match(
    new RegExp(`<${name}\\b[^>]*>([\\s\\S]*?)<\\/${name}\\s*>`, "i"),
  );
  return match ? decodeXml(match[1].trim()) : "";
}

function envelope(body, soapNamespace = soap11Namespace) {
  return `<?xml version="1.0" encoding="UTF-8"?>\n<soap:Envelope xmlns:soap="${soapNamespace}" xmlns:tns="${serviceNamespace}"><soap:Body>${body}</soap:Body></soap:Envelope>`;
}

function sendSoap(res, status, body, soapNamespace = soap11Namespace) {
  const contentType =
    soapNamespace === soap12Namespace ? "application/soap+xml" : "text/xml";
  return res.status(status).set("Content-Type", contentType).send(body);
}

function fault(message, soapNamespace = soap11Namespace) {
  const safeMessage = escapeXml(message);
  if (soapNamespace === soap12Namespace) {
    return envelope(
      `<soap:Fault><soap:Code><soap:Value>soap:Sender</soap:Value></soap:Code><soap:Reason><soap:Text xml:lang="en">${safeMessage}</soap:Text></soap:Reason></soap:Fault>`,
      soapNamespace,
    );
  }
  return envelope(
    `<soap:Fault><faultcode>soap:Client</faultcode><faultstring>${safeMessage}</faultstring></soap:Fault>`,
    soapNamespace,
  );
}

const wsdl = `<?xml version="1.0" encoding="UTF-8"?>
<definitions xmlns="http://schemas.xmlsoap.org/wsdl/" xmlns:soap="http://schemas.xmlsoap.org/wsdl/soap/" xmlns:tns="${serviceNamespace}" xmlns:xsd="http://www.w3.org/2001/XMLSchema" targetNamespace="${serviceNamespace}" name="FakeSoapService">
  <types><xsd:schema targetNamespace="${serviceNamespace}" elementFormDefault="qualified">
    <xsd:element name="Echo"><xsd:complexType><xsd:sequence><xsd:element name="message" type="xsd:string" minOccurs="0"/></xsd:sequence></xsd:complexType></xsd:element>
    <xsd:element name="EchoResponse"><xsd:complexType><xsd:sequence><xsd:element name="message" type="xsd:string"/><xsd:element name="receivedAt" type="xsd:string"/></xsd:sequence></xsd:complexType></xsd:element>
    <xsd:element name="GetStatus"><xsd:complexType/></xsd:element>
    <xsd:element name="GetStatusResponse"><xsd:complexType><xsd:sequence><xsd:element name="status" type="xsd:string"/><xsd:element name="serverTime" type="xsd:string"/></xsd:sequence></xsd:complexType></xsd:element>
    <xsd:element name="GetCustomer"><xsd:complexType><xsd:sequence><xsd:element name="customerId" type="xsd:string" minOccurs="0"/></xsd:sequence></xsd:complexType></xsd:element>
    <xsd:element name="GetCustomerResponse"><xsd:complexType><xsd:sequence><xsd:element name="customerId" type="xsd:string"/><xsd:element name="name" type="xsd:string"/><xsd:element name="email" type="xsd:string"/></xsd:sequence></xsd:complexType></xsd:element>
  </xsd:schema></types>
  <message name="EchoInput"><part name="parameters" element="tns:Echo"/></message><message name="EchoOutput"><part name="parameters" element="tns:EchoResponse"/></message>
  <message name="GetStatusInput"><part name="parameters" element="tns:GetStatus"/></message><message name="GetStatusOutput"><part name="parameters" element="tns:GetStatusResponse"/></message>
  <message name="GetCustomerInput"><part name="parameters" element="tns:GetCustomer"/></message><message name="GetCustomerOutput"><part name="parameters" element="tns:GetCustomerResponse"/></message>
  <portType name="FakeSoapPortType"><operation name="Echo"><input message="tns:EchoInput"/><output message="tns:EchoOutput"/></operation><operation name="GetStatus"><input message="tns:GetStatusInput"/><output message="tns:GetStatusOutput"/></operation><operation name="GetCustomer"><input message="tns:GetCustomerInput"/><output message="tns:GetCustomerOutput"/></operation></portType>
  <binding name="FakeSoapBinding" type="tns:FakeSoapPortType"><soap:binding style="document" transport="http://schemas.xmlsoap.org/soap/http"/>
    <operation name="Echo"><soap:operation soapAction="${serviceNamespace}/Echo"/><input><soap:body use="literal"/></input><output><soap:body use="literal"/></output></operation>
    <operation name="GetStatus"><soap:operation soapAction="${serviceNamespace}/GetStatus"/><input><soap:body use="literal"/></input><output><soap:body use="literal"/></output></operation>
    <operation name="GetCustomer"><soap:operation soapAction="${serviceNamespace}/GetCustomer"/><input><soap:body use="literal"/></input><output><soap:body use="literal"/></output></operation>
  </binding>
  <service name="FakeSoapService"><port name="FakeSoapPort" binding="tns:FakeSoapBinding"><soap:address location="${escapeXml(soapEndpoint)}"/></port></service>
</definitions>`;

const echoSoap11 = `<soap:Envelope xmlns:soap="${soap11Namespace}" xmlns:tns="${serviceNamespace}"><soap:Body><tns:Echo><tns:message>Hello SOAP</tns:message></tns:Echo></soap:Body></soap:Envelope>`;
const echoSoap12 = `<soap:Envelope xmlns:soap="${soap12Namespace}" xmlns:tns="${serviceNamespace}"><soap:Body><tns:Echo><tns:message>Hello SOAP</tns:message></tns:Echo></soap:Body></soap:Envelope>`;

const openApi = {
  openapi: "3.0.3",
  info: {
    title: "Fake SOAP API",
    version: "1.0.0",
    description:
      "OpenAPI description of the fake SOAP endpoint. Requests and responses are SOAP XML.",
  },
  servers: [{ url: soapUrl.origin }],
  paths: {
    [soapUrl.pathname]: {
      post: {
        summary: "Send a SOAP request",
        description:
          "Supports the Echo, GetStatus, and GetCustomer SOAP operations.",
        operationId: "sendSoapRequest",
        parameters: [
          {
            name: "SOAPAction",
            in: "header",
            required: false,
            schema: { type: "string" },
            example: `${serviceNamespace}/Echo`,
          },
        ],
        requestBody: {
          required: true,
          content: {
            "text/xml": {
              schema: { type: "string" },
              examples: { Echo: { value: echoSoap11 } },
            },
            "application/soap+xml": {
              schema: { type: "string" },
              examples: { Echo: { value: echoSoap12 } },
            },
          },
        },
        responses: {
          200: {
            description: "SOAP operation succeeded.",
            content: {
              "text/xml": { schema: { type: "string" } },
              "application/soap+xml": { schema: { type: "string" } },
            },
          },
          400: {
            description:
              "Malformed SOAP request; response contains a SOAP Fault.",
            content: {
              "text/xml": { schema: { type: "string" } },
              "application/soap+xml": { schema: { type: "string" } },
            },
          },
          500: {
            description:
              "Unknown SOAP operation; response contains a SOAP Fault.",
            content: {
              "text/xml": { schema: { type: "string" } },
              "application/soap+xml": { schema: { type: "string" } },
            },
          },
        },
      },
    },
  },
};

app.get("/soap", (req, res) => {
  if ("wsdl" in req.query) {
    return res.type("application/xml").send(wsdl);
  }
  return res.json({
    name: "Fake SOAP API",
    wsdl: "/soap?wsdl",
    endpoint: "/soap",
  });
});

app.get("/openapi.json", (req, res) => {
  return res.json(openApi);
});

app.post("/soap", (req, res) => {
  const xml = req.body;
  if (typeof xml !== "string" || !xml.trim()) {
    return sendSoap(res, 400, fault("Expected a SOAP XML request body."));
  }

  const soapNamespace = xml.includes(soap12Namespace)
    ? soap12Namespace
    : soap11Namespace;
  const bodyMatch = xml.match(
    /<(?:[\w.-]+:)?Body\b[^>]*>([\s\S]*?)<\/(?:[\w.-]+:)?Body\s*>/i,
  );
  if (!bodyMatch) {
    return sendSoap(
      res,
      400,
      fault("SOAP Body element is missing.", soapNamespace),
      soapNamespace,
    );
  }

  const operationMatch = bodyMatch[1].match(/<([\w.-]+:)?([\w.-]+)\b[^>]*>/);
  if (!operationMatch) {
    return sendSoap(
      res,
      400,
      fault("SOAP Body must contain an operation.", soapNamespace),
      soapNamespace,
    );
  }

  const operation = operationMatch[2];
  let responseBody;

  switch (operation) {
    case "Echo": {
      const message = escapeXml(findElement(bodyMatch[1], "message"));
      responseBody = `<tns:EchoResponse><tns:message>${message}</tns:message><tns:receivedAt>${new Date().toISOString()}</tns:receivedAt></tns:EchoResponse>`;
      break;
    }
    case "GetStatus":
      responseBody = `<tns:GetStatusResponse><tns:status>OK</tns:status><tns:serverTime>${new Date().toISOString()}</tns:serverTime></tns:GetStatusResponse>`;
      break;
    case "GetCustomer": {
      const customerId = findElement(bodyMatch[1], "customerId") || "1001";
      const customer =
        customerId === "1001"
          ? { name: "Alex Morgan", email: "alex.morgan@example.test" }
          : {
              name: "Sample Customer",
              email: `customer${customerId}@example.test`,
            };
      responseBody = `<tns:GetCustomerResponse><tns:customerId>${escapeXml(customerId)}</tns:customerId><tns:name>${escapeXml(customer.name)}</tns:name><tns:email>${escapeXml(customer.email)}</tns:email></tns:GetCustomerResponse>`;
      break;
    }
    default:
      return sendSoap(
        res,
        500,
        fault(`Unknown SOAP operation: ${operation}`, soapNamespace),
        soapNamespace,
      );
  }

  return sendSoap(
    res,
    200,
    envelope(responseBody, soapNamespace),
    soapNamespace,
  );
});

app.listen(port, () => {
  console.log(`Fake SOAP API listening at http://localhost:${port}/soap`);
});
