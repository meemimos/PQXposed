// Public test vectors for the xpub leak check. Nothing here is a real wallet.
// Source: the BIP-39 test mnemonic 'abandon abandon abandon abandon abandon abandon
// abandon abandon abandon abandon abandon about'.
//   bip84: m/84'/0'/0' account key. The zpub and the first receive/change addresses match
//          the BIP-84 test vectors. xpub and ypub are the same key with other version bytes,
//          and the p2pkh and p2sh lists are the same child keys in the other script formats,
//          so a leak in any encoding of the key is caught.
//   bip86: m/86'/0'/0' account key. receive[0].p2tr matches the BIP-86 test vector. The p2pkh, p2sh
//          and p2wpkh lists are the same child keys in the single-signature formats, which a plain xpub also previews.
//          All ten bip86 p2tr values (receive and change, indexes 0 to 4) were re-checked against
//          bip_utils Bip86 on the same mnemonic. They are watched by the leak check even while the
//          xpub wallet scan (#41) does not preview P2TR, so they need not appear on the page.
// Values are generated with a reference library, not by the code under test.
export const BIP84 = {
  "zpub": "zpub6rFR7y4Q2AijBEqTUquhVz398htDFrtymD9xYYfG1m4wAcvPhXNfE3EfH1r1ADqtfSdVCToUG868RvUUkgDKf31mGDtKsAYz2oz2AGutZYs",
  "xpub": "xpub6CatWdiZiodmUeTDp8LT5or8nmbKNcuyvz7WyksVFkKB4RHwCD3XyuvPEbvqAQY3rAPshWcMLoP2fMFMKHPJ4ZeZXYVUhLv1VMrjPC7PW6V",
  "ypub": "ypub6XR9pJPUsVBFKweLeV85HtwdxjjmKEuUr6djm9mNdkh47X7ASsD6byaXFotRAKByFoWgSzCuoTjaYdrv2yoJroLAPtBuHFjVm5vNmhyNehE",
  "receive": [
    {
      "p2wpkh": "bc1qcr8te4kr609gcawutmrza0j4xv80jy8z306fyu",
      "p2pkh": "1JaUQDVNRdhfNsVncGkXedaPSM5Gc54Hso",
      "p2sh": "3GtVZYzsKF6Feikdjd4bDyPdAiyeHANY9b"
    },
    {
      "p2wpkh": "bc1qnjg0jd8228aq7egyzacy8cys3knf9xvrerkf9g",
      "p2pkh": "1FGr5rndZHDypjwMWqudNrKtnPHhugFXVg",
      "p2sh": "3F6eH8MTJeGUNvetRLt6RHFdA7oc8PH6r4"
    },
    {
      "p2wpkh": "bc1qp59yckz4ae5c4efgw2s5wfyvrz0ala7rgvuz8z",
      "p2pkh": "12Bx82ZNx4sZVRfHcBDyEYEevnfSyeYBfG",
      "p2sh": "322zHJHs7RgYUt8eoE3Ps8iKMQ2CS8tMwd"
    },
    {
      "p2wpkh": "bc1qgl5vlg0zdl7yvprgxj9fevsc6q6x5dmcyk3cn3",
      "p2pkh": "17ZDsck7dRdhVvnYfANNnSv522xhsDPJMd",
      "p2sh": "33a2bSteqmJXJWJV3rWmtGbzyiSgoppJ7U"
    },
    {
      "p2wpkh": "bc1qm97vqzgj934vnaq9s53ynkyf9dgr05rargr04n",
      "p2pkh": "1Lpy5RHkwSho9HJrfSGTvxXi6ysCJqjRYb",
      "p2sh": "3LdkyF4cQyNqeKt75Ni4CFSKRfnFQji8aZ"
    }
  ],
  "change": [
    {
      "p2wpkh": "bc1q8c6fshw2dlwun7ekn9qwf37cu2rn755upcp6el",
      "p2pkh": "16fuuGhkywq9pB7BBxi3btQ3C3s4f4dz1N",
      "p2sh": "3EjM76QBfwkwVoPKaHvt1cMz2NXYfQoKUE"
    },
    {
      "p2wpkh": "bc1qggnasd834t54yulsep6fta8lpjekv4zj6gv5rf",
      "p2pkh": "172oL7LRYCS9MZnAWGHNh95NY5wAYLBPwE",
      "p2sh": "3CeDv5hk765B5GDgfUUESLdL12ZdY4CiPm"
    },
    {
      "p2wpkh": "bc1qn8alfh45rlsj44pcdt0f2cadtztgnz4gq3h3uf",
      "p2pkh": "1F3CDbaau2RHGqqckV3DmzLBDSmeJKo33W",
      "p2sh": "3Ei6Yxx66ynmNZ7ak6yKrQuPvXULhyKP77"
    },
    {
      "p2wpkh": "bc1qv6vaedpeke2lxr3q0wek8dd7nzhut9w0eqkz9z",
      "p2pkh": "1AMWF6V88ck5qo3NxNpzrLTkYaizX6qEec",
      "p2sh": "3BRiSGm88CapLGdQD2j4zqgt3SuhAUbz6W"
    },
    {
      "p2wpkh": "bc1qetrkzfslk0d4kqjnu29fdh04tkav9vj3k36vuh",
      "p2pkh": "1KVCLt1QWhG7HhEx1Ks4JbNYdSo3p59trb",
      "p2sh": "36umFPJYafVfCuUYCUWSwDHt7PHSzAoux5"
    }
  ]
};

export const BIP86 = {
  "xpub": "xpub6BgBgsespWvERF3LHQu6CnqdvfEvtMcQjYrcRzx53QJjSxarj2afYWcLteoGVky7D3UKDP9QyrLprQ3VCECoY49yfdDEHGCtMMj92pReUsQ",
  "receive": [
    {
      "p2tr": "bc1p5cyxnuxmeuwuvkwfem96lqzszd02n6xdcjrs20cac6yqjjwudpxqkedrcr",
      "p2pkh": "1NsJS4DAHLcegD63trZurmkLm23TRAujXd",
      "p2sh": "39oRj36VbCJdky8wsPCT5FMQNRUUekuoUr",
      "p2wpkh": "bc1qalwlmdxd2ggue4290ekzxl9tetg56neexr6amw"
    },
    {
      "p2tr": "bc1p4qhjn9zdvkux4e44uhx8tc55attvtyu358kutcqkudyccelu0was9fqzwh",
      "p2pkh": "14BsRPbmx8geebmp9RxyzHbvR3cYe6CY6T",
      "p2sh": "35W64X84EWyx2rnyRwH4nTFGszpRKyqDsy",
      "p2wpkh": "bc1qytm2qwnmv7lys5w6gpfxfzydwpwey5dy4zw9v6"
    },
    {
      "p2tr": "bc1p0d0rhyynq0awa9m8cqrcr8f5nxqx3aw29w4ru5u9my3h0sfygnzs9khxz8",
      "p2pkh": "1Dxa7UaxBsJ6DCxt4ELrXab5ZtsY2DXTZi",
      "p2sh": "3G3K6gso31bGeQ7SrxVMJ7PwMRVQSUzQm6",
      "p2wpkh": "bc1q3cjqwz6gvaq7u3cwuueeg370cpratsyg8qpke2"
    },
    {
      "p2tr": "bc1py0vryk8aqusz65yzuudypggvswzkcpwtau8q0sjm0stctwup0xlqkkxler",
      "p2pkh": "1KSpaBeexuTVVy4kNQqwS1u7rsvpDfyyTv",
      "p2sh": "3A63qxdbidEuHhoZVtn6tpmVG8DuUqG3jW",
      "p2wpkh": "bc1qef29l455d8erlyng8vum68wwxq0uv9dy9hx292"
    },
    {
      "p2tr": "bc1pjpp8nwqvhkx6kdna6vpujdqglvz2304twfd308ve5ppyxpmcjufs7k6xyr",
      "p2pkh": "1FEPM895j95ny2y1MSPXdj3PxoS1XwmEiB",
      "p2sh": "386HVHXTJx7BQKpvYuynW7Ax7WqjH8PeLW",
      "p2wpkh": "bc1qnsva9gg4mhqz75ljzjlls27t6a6xvahzj3u3wh"
    }
  ],
  "change": [
    {
      "p2tr": "bc1p3qkhfews2uk44qtvauqyr2ttdsw7svhkl9nkm9s9c3x4ax5h60wqwruhk7",
      "p2pkh": "1MB494PTr8HLyDdVB265D4PV6tzAQVnGft",
      "p2sh": "31iWotSmU4Z3icXcid7eqc1RR6R76wC2PN",
      "p2wpkh": "bc1qm4y5h28kytu6uftd94vtcjppffk5sx0hgat2c5"
    },
    {
      "p2tr": "bc1ptdg60grjk9t3qqcqczp4tlyy3z47yrx9nhlrjsmw36q5a72lhdrs9f00nj",
      "p2pkh": "1J5sA9z2E7c9RVact4LxXWsAsAV4Ng7Q6K",
      "p2sh": "3B3ewQRiBwJchbLBZEurQkNdv3tMJJTMHU",
      "p2wpkh": "bc1qhdj6hlgvmajvvj94frph396hp7246mmlnjs74h"
    },
    {
      "p2tr": "bc1pgcwgsu8naxp7xlp5p7ufzs7emtfza2las7r2e7krzjhe5qj5xz2q88kmk5",
      "p2pkh": "1QApPPv8gT3mA98vKFExPdsdFQ6ueVZjry",
      "p2sh": "3Fy6Tnjb2T8MVq1ZsvnrFJhwwCPWirWZBm",
      "p2wpkh": "bc1qlcnrznlsd4fjlrpwz84hecdwwdmljs8hmuflfr"
    },
    {
      "p2tr": "bc1pmfz8mvmmqhlw58hmfa6h6au0ulglhjhzzj2628kn95eqtc20rp6s28077a",
      "p2pkh": "1GRXuMHRWczQUQjAyANANhEuceFUyVsDgQ",
      "p2sh": "3MisKBDvL28xhauN3hbJavWPG7rsSesCJ1",
      "p2wpkh": "bc1q4yk65ll6nkeh9q95z3n0lh6cpg05cjdkxpkfwn"
    },
    {
      "p2tr": "bc1p7j0q2qrex3pm4hat5lwyjez8tf3jwq0rxdexxted37ddzhck492qas3wav",
      "p2pkh": "1XHaDFVfimSSUvHtJcE2yuRSxh1GNXSZJ",
      "p2sh": "38wDwRNZj9YQWUHEt9VvE4R2sgYKc1qutj",
      "p2wpkh": "bc1qqka9q8kpkfgwgj334dg7fahgu05pdp2qjk5d8a"
    }
  ]
};

// Every string a leak could show up as, for one fixture.
export const secretsOf = f => [f.xpub, f.ypub, f.zpub, ...[...f.receive, ...f.change].flatMap(r => Object.values(r))].filter(Boolean);
