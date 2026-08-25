<?php
include('../connection.php');
include("session_making.php");
?>

<link href="stylesheet.css" rel="stylesheet" type="text/css" />
<link href="stylesheet1.css" rel="stylesheet" type="text/css" />
<link href="styles.css" rel="stylesheet" type="text/css" />


<body>
<table width="900" border="0" align="center" cellpadding="0" cellspacing="0">
  <tr>
    <td align="center" valign="top"></td>
  </tr>
  <tr>
    <td align="left" valign="top" height="10"></td>
  </tr>
  <tr>
    <td align="left" valign="top"><table width="100%" border="0" cellspacing="0" cellpadding="0">
      <tr>
        <td width="27" align="left" valign="top" class="tbtoplft"></td>
        <td width="846" align="center" valign="middle" class="tbtopbg"><span class="tttxt">Vendor View</span></td>
        <td width="27" align="left" valign="top" class="tbtoprit">&nbsp;</td>
      </tr>
      <tr>
        <td align="left" valign="top" class="tblftbg">&nbsp;</td>
        <td align="right" valign="middle" bgcolor="#F2FAFD"><a href="admin_vendor_details.php"><img src="images/new_ico/add.jpg" alt="img" width="15" height="15" border="0" title="add" /></a></td>
        <td align="left" valign="top" class="tbritbg">&nbsp;</td>
      </tr>
      <tr>
        <td align="left" valign="top" class="tblftbg">&nbsp;</td>
        <td align="center" valign="middle" bgcolor="#F2FAFD">
        <form name="form1" method="post" action="">
									<table bgcolor="#F4F4F4" align="center" cellpadding="0" cellspacing="0" width="65%" class="tablebor">
<tr>
											<td width="39%" align="left" class="formtxt">Vendor Name</td>
		                    <td colspan="5" align="left" class="formtxt">Fuel Charge</td>
				      <td width="19%" align="left" class="formtxt">Actions</td>
									  </tr>
										<tr><td colspan="7"><hr style="color:#F4F4F4;" /></td></tr>
										
													<tr>
														<td align="left" class="fonttab"></td>
														<td width="0%" align="left" class="fonttab"></td>
														<td width="21%" align="left" class="fonttab"></td>
														<td width="6%" align="left" class="fonttab"></td>
													  <td width="5%" align="left" class="fonttab"></td>													
													  <td width="10%" align="left"></td>
									  </tr>
													 
												<?php
											$select = "select * from t_vendor_details";
											$qry = mysql_query($select);
											while($fetch = mysql_fetch_array($qry))
											{
											?>
												<tr>
													<td align="left" class="innerformtxt"><?php echo $fetch['f_vendor']; ?></td>
												  <td height="30" colspan="5" align="left" class="innerformtxt"><?php echo $fetch['f_fuel']; ?></td>
									  <td align="left">
												 
														<a href="admin_vendor_details_edit.php?id=<?php echo $fetch['f_vendor_id']; ?>"><img src="images/new_ico/edit.jpg" width="15" height="15" border="0" title="Edit" alt="Edit" /></a>													</td>
									  </tr>
												 
											 <?php 
												  }
												?>
									</table>
		    </form>         </td>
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
