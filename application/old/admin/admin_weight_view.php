<?php

include('weight_action.php');
?>

<link href="stylesheet.css" rel="stylesheet" type="text/css" />
<link href="stylesheet1.css" rel="stylesheet" type="text/css" />
<link href="styles.css" rel="stylesheet" type="text/css" />


<body>
<table width="900" border="0" align="center" cellpadding="0" cellspacing="0">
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
        <td width="846" align="center" valign="middle" class="tbtopbg"><span class="tttxt">Agreement View</span></td>
        <td width="27" align="left" valign="top" class="tbtoprit">&nbsp;</td>
      </tr>
      <tr>
        <td align="left" valign="top" class="tblftbg">&nbsp;</td>
        <td align="center" valign="middle" bgcolor="#F2FAFD">
        <form name="frm" id="frm" method="post">
					 	<table align="center" cellpadding="0" cellspacing="0" width="100%">
							<tr><td>&nbsp;</td></tr>
							<tr><td>&nbsp;</td></tr>
							<tr><td align="center" valign="middle"><label></label></td></tr>							
							<tr>
								<td>
                                
                                
						
                                    
									<table bgcolor="#F4F4F4" align="center" cellpadding="0" cellspacing="0" width="69%" class="tablebor">
<tr>
											<td width="26%" height="30" align="left" class="formtxt">Customer  name</td>
				      <td align="left" width="28%" class="formtxt">Vendor Name</td>
						    <td colspan="4" align="left" class="formtxt">Destination</td>
				      <td width="18%" align="left" class="formtxt">Actions</td>
									  </tr>
										<tr><td colspan="7"><hr style="color:#F4F4F4;" /></td></tr>
										
													<tr>
														<td align="left" class="fonttab"></td>
														<td align="left" class="fonttab"></td>
														<td width="3%" align="left" class="fonttab"></td>
														<td width="14%" align="left" class="fonttab"></td>
														<td width="3%" align="left" class="fonttab"></td>													
														<td width="8%" align="left"></td>
									  </tr>
													 
												<?php
												$select = "select cu.*,ve.*,cus.*,de.* from t_cust_agri AS cu LEFT JOIN t_vendor_details AS ve ON cu.f_ven_name =ve.f_vendor_id LEFT JOIN t_cust_details AS cus ON cu.f_com_name=cus.f_cust_id LEFT JOIN t_country AS de ON de.f_counid=cu.f_destination where 1";
											//$select = "select de.*,ve.* from t_destination AS de LEFT JOIN t_vendor_details AS ve ON de.f_vendor_id=ve.f_vendor_id where 1";
											$qry = mysql_query($select);
											while($fetch = mysql_fetch_array($qry))
											{
											?>
												<tr>
													<td align="left" class="innerformtxt"><?php echo $fetch['f_comp_name']; ?></td>
												  <td align="left" class="innerformtxt"><?php echo $fetch['f_vendor']; ?></td>
												  <td colspan="4" align="left" class="innerformtxt"><?php echo $fetch['f_country']; ?></td>
												  <td align="left">
												
               
                                                        <a href="admin_weight_details_edit.php?id=<?php echo $fetch['f_agid']; ?>">	 <img src="images/new_ico/edit.jpg" width="25" height="25" border="0" title="Edit" alt="Edit" /></a>												</td><?php }
														?>
									  </tr>
												 
											
									</table>
							    </td>
							</tr>
							<tr><td>&nbsp;</td></tr>
						</table>	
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
