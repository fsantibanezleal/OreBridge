"""Exercise the actual encrypted OPC UA channel with a pinned server certificate."""

import asyncio
import ipaddress
import socket
from datetime import UTC, datetime, timedelta

import pytest
from cryptography import x509
from cryptography.exceptions import InvalidSignature
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import rsa
from cryptography.x509.oid import ExtendedKeyUsageOID, NameOID

from app.gateway import GatewayConfig, OPCReader


def certificate(directory, name, uri):
    key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    subject = x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, name)])
    now = datetime.now(UTC)
    cert = (
        x509.CertificateBuilder()
        .subject_name(subject).issuer_name(subject).public_key(key.public_key())
        .serial_number(x509.random_serial_number())
        .not_valid_before(now - timedelta(days=1)).not_valid_after(now + timedelta(days=1))
        .add_extension(x509.SubjectAlternativeName([
            x509.UniformResourceIdentifier(uri), x509.DNSName("localhost"),
            x509.IPAddress(ipaddress.ip_address("127.0.0.1")),
        ]), critical=False)
        .add_extension(x509.ExtendedKeyUsage([
            ExtendedKeyUsageOID.CLIENT_AUTH, ExtendedKeyUsageOID.SERVER_AUTH,
        ]), critical=False)
        .sign(key, hashes.SHA256())
    )
    cert_path, key_path = directory / f"{name}.der", directory / f"{name}.pem"
    cert_path.write_bytes(cert.public_bytes(serialization.Encoding.DER))
    key_path.write_bytes(key.private_bytes(
        serialization.Encoding.PEM, serialization.PrivateFormat.PKCS8, serialization.NoEncryption()
    ))
    return cert_path, key_path


def test_encrypted_channel_rejects_wrong_server_pin(tmp_path):
    from asyncua import Server, ua

    server_cert, server_key = certificate(tmp_path, "server", "urn:orebridge:test:server")
    client_cert, client_key = certificate(tmp_path, "client", "urn:freeopcua:client")
    wrong_cert, _ = certificate(tmp_path, "wrong", "urn:orebridge:test:server")

    async def run():
        with socket.socket() as sock:
            sock.bind(("127.0.0.1", 0))
            port = sock.getsockname()[1]
        server = Server()
        await server.init()
        await server.set_application_uri("urn:orebridge:test:server")
        server.set_endpoint(f"opc.tcp://127.0.0.1:{port}")
        await server.load_certificate(server_cert)
        await server.load_private_key(server_key)
        server.set_security_policy([ua.SecurityPolicyType.Basic256Sha256_SignAndEncrypt])
        ns = await server.register_namespace("urn:orebridge:secure-test")
        node = await server.nodes.objects.add_variable(ua.NodeId("feed", ns), "feed", 720.0)
        await server.historize_node_data_change(node, period=timedelta(hours=1))
        binding = {"tag_id": "ROM.feed", "asset_id": "ROM", "unit": "t/h",
                   "node_id": node.nodeid.to_string(), "freshness_basis": "source"}

        def reader(pin):
            return OPCReader(GatewayConfig(
                endpoint=f"opc.tcp://127.0.0.1:{port}", token="local-test-token-32-characters",
                bindings=(binding,),
                security_string=f"Basic256Sha256,SignAndEncrypt,{client_cert},{client_key},{pin}",
            ))

        async with server:
            good = reader(server_cert)
            try:
                records = await good.read()
                assert records[0]["quality"] == "good" and records[0]["value"] == 720
                await node.write_value(721.0)
                await asyncio.sleep(0.15)
                end = datetime.now(UTC)
                history = await good.read_history("ROM.feed", end - timedelta(minutes=1), end, 10)
                assert any(sample["value"] == 721 for sample in history["samples"])
                assert good._client is not good._history_client
            finally:
                await good.close()
            bad = reader(wrong_cert)
            try:
                with pytest.raises((TimeoutError, InvalidSignature, ua.UaError)):
                    await bad.read()
            finally:
                await bad.close()
            await node.write_value(720.0)
            control = reader(server_cert)
            try:
                assert (await control.read())[0]["quality"] == "good"
            finally:
                await control.close()

    asyncio.run(run())
