<?php 

 $nam=$_REQUEST['txtname'];

$pho=$_REQUEST['txtphone'];

$mail=$_REQUEST['txtemail'];

$enq=$_POST['txtarea'];

$fromemail="info@uniex.in";
$tomail="uniexmaa@gmail.com";

$sub="Regarding Enquiry";

 $message="<table width='380' border='0' cellpadding='0' cellspacing='0' style='border-left:1px solid #0099FF;'>

	<tr>

    	<td width='92' height='40' align='left' valign='middle' style='font-family:Arial, Helvetica, sans-serif; color:#0099FF; font-weight:bold; font-size:14px; padding-left:5px;'>Name</td>

      <td width='11' height='40' align='left' valign='middle' style='font-family:Arial, Helvetica, sans-serif; color:#0099FF; font-weight:bold; font-size:14px;'>:</td>

    <td width='276' height='40' align='left' valign='middle' style='font-family:Arial, Helvetica, sans-serif; color:#333333; font-size:12px;'>$nam</td>

  </tr>

    <tr>

      <td height='40' align='left' valign='middle' style='font-family:Arial, Helvetica, sans-serif; color:#0099FF; font-weight:bold; font-size:14px; padding-left:5px;'>Phone No</td>

      <td height='40' align='left' valign='middle' style='font-family:Arial, Helvetica, sans-serif; color:#0099FF; font-weight:bold; font-size:14px;'>:</td>

      <td height='40' align='left' valign='middle' style='font-family:Arial, Helvetica, sans-serif; color:#333333; font-size:12px;'>$pho</td>

    </tr>

    <tr>

   	  	<td width='92' height='40' align='left' valign='middle' style='font-family:Arial, Helvetica, sans-serif; color:#0099FF; font-weight:bold; font-size:14px; padding-left:5px;'>E-Mail</td>

        <td width='11' height='40' align='left' valign='middle' style='font-family:Arial, Helvetica, sans-serif; color:#0099FF; font-weight:bold; font-size:14px;'>:</td>

      <td width='276' height='40' align='left' valign='middle' style='font-family:Arial, Helvetica, sans-serif; color:#333333; font-size:12px;'>$mail</td>

  </tr>

    <tr>

    	<td width='92' height='40' align='left' valign='middle' style='font-family:Arial, Helvetica, sans-serif; color:#0099FF; font-weight:bold; font-size:14px; padding-left:5px;'>Message</td>

        <td width='11' height='40' align='left' valign='middle' style='font-family:Arial, Helvetica, sans-serif; color:#0099FF; font-weight:bold; font-size:14px;'>:</td>

      <td width='276' height='40' align='left' valign='middle' style='font-family:Arial, Helvetica, sans-serif; color:#333333; font-size:12px;'>$enq</td>

  </tr>

</table>";

$headers = 'MIME-Version: 1.0' . "\r\n";



$headers .= 'Content-type: text/html; charset=iso-8859-1' . "\r\n";



$headers .="From:$fromemail\n";



$res=mail($tomail, $sub, $message, $headers);
if($res)
{
echo "1";
//@header("Location:contact.html");
}
else{
echo "0";
//echo "mail not delivererd";
}









?>