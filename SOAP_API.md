# Fake SOAP API

This project includes a small, in-memory SOAP mock implemented in `server.js` with Express. It is intended for local development and examples; it is not a real customer service or a complete SOAP/XML implementation.

## Run the server

```sh
npm install
npm start
```

The server listens at `http://localhost:3000` by default. Set the `PORT` environment variable to select another port. The service endpoint is `http://localhost:3000/soap`, and its WSDL is available at `http://localhost:3000/soap?wsdl`.

When accessing the service through a public tunnel or reverse proxy, configure that service to allow anonymous/public access; otherwise the URL may return a sign-in HTML page instead of WSDL XML. Set `SOAP_PUBLIC_URL` to the externally reachable SOAP endpoint so the WSDL advertises the correct address (rather than `localhost`). For example, in PowerShell:

```powershell
$env:SOAP_PUBLIC_URL = "https://your-public-host/soap"
npm start
```

Then import `https://your-public-host/soap?wsdl`. Confirm the WSDL URL returns XML (`application/xml` or `text/xml`) and not an HTML tunnel access page. CORS settings do not bypass tunnel authentication and generally do not affect server-side SOAP importers.

## Swagger UI / OpenAPI

Swagger UI cannot import the SOAP WSDL directly. For Swagger UI, use the OpenAPI 3.0 document at `http://localhost:3000/openapi.json` (or `https://your-public-host/openapi.json` through your public tunnel). The document describes the SOAP XML request/response formats for `POST /soap`; it does not convert the SOAP service into a JSON REST API.

A `GET` to `/soap` without the `wsdl` query parameter returns a small JSON service summary. SOAP requests use `POST /soap` with an XML request body.

## Service details

- **Service:** `FakeSoapService`
- **Namespace:** `http://example.com/fake-soap`
- **Endpoint:** `/soap`
- **SOAP 1.1:** send `Content-Type: text/xml` (optionally include the `SOAPAction` header).
- **SOAP 1.2:** send `Content-Type: application/soap+xml`.

### Operations

| Operation | Input | Output |
| --- | --- | --- |
| `Echo` | `message` (optional string) | Same `message` and an ISO 8601 `receivedAt` timestamp |
| `GetStatus` | None | `status` (`OK`) and an ISO 8601 `serverTime` timestamp |
| `GetCustomer` | `customerId` (optional string; defaults to `1001`) | `customerId`, `name`, and `email` |

`GetCustomer` returns the sample Alex Morgan (`alex.morgan@example.test`) for ID `1001`. Other IDs return a generated sample customer with the email `customer<ID>@example.test`. All records are fake.

## Example: SOAP 1.1 Echo

```sh
curl -X POST http://localhost:3000/soap \
  -H "Content-Type: text/xml; charset=utf-8" \
  -H 'SOAPAction: "http://example.com/fake-soap/Echo"' \
  --data-binary '<soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/" xmlns:tns="http://example.com/fake-soap"><soap:Body><tns:Echo><tns:message>Hello SOAP</tns:message></tns:Echo></soap:Body></soap:Envelope>'
```

The response is a SOAP envelope containing `<tns:EchoResponse>`, the echoed message, and a generated `receivedAt` timestamp.

## Example: SOAP 1.2 GetCustomer

```sh
curl -X POST http://localhost:3000/soap \
  -H "Content-Type: application/soap+xml; charset=utf-8" \
  --data-binary '<soap:Envelope xmlns:soap="http://www.w3.org/2003/05/soap-envelope" xmlns:tns="http://example.com/fake-soap"><soap:Body><tns:GetCustomer><tns:customerId>1001</tns:customerId></tns:GetCustomer></soap:Body></soap:Envelope>'
```

SOAP 1.1 responses use `text/xml`; SOAP 1.2 responses use `application/soap+xml`. Invalid requests and unknown operations return a SOAP Fault. Unknown operations use HTTP 500; malformed or missing SOAP bodies use HTTP 400.

## Limitations

This mock recognizes a few simple XML elements and supports the listed operations only. It does not validate requests against the WSDL, implement authentication, persist data, or provide full XML namespace/parser behavior. Do not use it for production or real customer data.