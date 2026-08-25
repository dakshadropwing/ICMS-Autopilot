<?php
ob_start();
session_start();
include('../connection.php');


                                 $idd=$_GET['id'];							 
								
								//$search ="select sh.*,ve.*,cu.*,ma.* from t_ship_details AS sh LEFT JOIN t_vendor_details AS ve ON sh.f_vendornam=ve.f_vendor_id LEFT JOIN t_cust_details AS cu ON sh.f_customer=cu.f_cust_id LEFT JOIN t_manifest AS ma ON sh.f_manifest_no = ma.f_manno  where sh.f_customer='$idd'";
								$search="select * from t_cust_details where f_cust_id='$idd'";
								$qr=mysql_query($search);
								$res=mysql_fetch_array($qr);
								
								$cuname=$res['f_cust_name'];
								$company=$res['f_comp_name'];
								$addr=$res['f_address'];
								$pho=$res['f_phone'];
								$mail=$res['f_mail'];
								$dat=$res['f_agree_date'];
								$valfr=$res['f_valid_from'];
								$valup=$res['f_valid_upto'];
?>

<link href="stylesheet.css" rel="stylesheet" type="text/css" />
<link href="stylesheet1.css" rel="stylesheet" type="text/css" />


<body>
<table width="900" border="0" align="center" cellpadding="0" cellspacing="0" bgcolor="#FFFFFF">
  <tr>
    <td align="center" valign="top"><?php include("session_making.php");?></td>
  </tr>
  <tr>
    <td align="left" valign="top" height="10"></td>
  </tr>
  <tr>
    <td align="left" valign="top"><table width="100%" border="0" cellspacing="0" cellpadding="0">
      <tr>
        <td width="27" align="left" valign="top" class="tbtoplft"></td>
        <td width="846" align="center" valign="middle" class="tbtopbg"><span class="tttxt">Customer Report</span></td>
        <td width="27" align="left" valign="top" class="tbtoprit">&nbsp;</td>
      </tr>
      <tr>
        <td align="left" valign="top" class="tblftbg">&nbsp;</td>
        <td align="center" valign="middle" bgcolor="#F2FAFD">
        <form id="form" name="form1" method="post" action="">
          <br /><table width="365" border="0" cellspacing="0" cellpadding="0">
            <tr>
              <td width="148" height="30" class="formtxt">Company Name</td>
              <td width="23" height="30" class="formtxt">;</td>
              <td width="194" height="30" class="innerformtxt"><?php echo $company ;?></td>
            </tr>
            <tr>
              <td height="30" class="formtxt">Customer Name</td>
              <td height="30" class="formtxt">;</td>
              <td height="30" class="innerformtxt"><?php echo $cuname ;?></td>
            </tr>
            <tr>
              <td height="30" class="formtxt">Address</td>
              <td height="30" class="formtxt">;</td>
              <td height="30" class="innerformtxt"><?php echo $addr ;?></td>
            </tr>
            <tr>
              <td height="30" class="formtxt">Phone</td>
              <td height="30" class="formtxt">;</td>
              <td height="30" class="innerformtxt"><?php echo $pho ;?></td>
            </tr>
            <tr>
              <td height="30" class="formtxt">E-Mail</td>
              <td height="30" class="formtxt">;</td>
              <td height="30" class="innerformtxt"><?php echo $mail ;?></td>
            </tr>
            <tr>
              <td height="30" class="formtxt">AgreeMent Date</td>
              <td height="30" class="formtxt">;</td>
              <td height="30" class="innerformtxt"><?php echo $dat ;?></td>
            </tr>
            <tr>
              <td height="30" class="formtxt">Valid From</td>
              <td height="30" class="formtxt">;</td>
              <td height="30" class="innerformtxt"><?php echo $valfr ;?></td>
            </tr>
            <tr>
              <td height="30" class="formtxt">Valid Upto</td>
              <td height="30" class="formtxt">;</td>
              <td height="30" class="innerformtxt"><?php echo $valup ;?></td>
            </tr>
          </table>
<br />
            </form>
        </td>
        <td align="left" valign="top" class="tbritbg">&nbsp;</td>
      </tr>
      <tr>
        <td align="left" valign="top" class="tbdowlft">&nbsp;</td>
        <td align="center" valign="middle" class="tbdowbg">&nbsp;</td>
        <td align="left" valign="top" class="tbdowrit">&nbsp;</td>
      </tr>
    </table></td>
  </tr>
  <tr>
    <td align="center" valign="top" height="10"></td>
  </tr>
  <tr>
    <td align="center" valign="top"><?php include("admin_footer.php");?></td>
  </tr>
</table>
</body>
</html>
